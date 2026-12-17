import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { parseSimc, type SimcProfile } from '../../src/core/simc';
import { bagCandidates, equippedRating } from '../../src/core/candidates';
import { computePercents } from '../../src/core/stats';
import { itemRating } from '../../src/core/itemRating';
import { STATS, type SeasonData, type StatVector } from '../../src/core/types';
import { findRaceFor, findSpecFor, talentRanksFor } from '../../src/ui/derive';

/**
 * Golden check (plan Task 11): the equipped gear of a real SimC addon export (anonymised) against the four secondary
 * percentages of the in-game character sheet, no buffs. The sheet shows two decimals, so ±0.01 is the strictest fair check.
 */
const data = JSON.parse(readFileSync('public/data/midnight-s2/season.json', 'utf8')) as SeasonData;
const expected = JSON.parse(readFileSync('tests/golden/expected.json', 'utf8')) as Record<string, { noBuffs: StatVector }>;
const load = (name: string) => parseSimc(readFileSync(`tests/golden/${name}.simc.txt`, 'utf8'));

function noBuffs(p: SimcProfile): StatVector {
  const spec = findSpecFor(data, p)!;
  const race = findRaceFor(data, p.race)!;
  const { rating } = equippedRating(p, data);
  return computePercents(rating, { spec, race, talentRanks: talentRanksFor(p.talents, spec, data), buffs: [] }, data).noBuffs;
}

describe.each(Object.keys(expected))('golden: %s', (name) => {
  const p = load(name);
  it('matches the character sheet (no buffs) within 0.01', () => {
    const got = noBuffs(p);
    for (const s of STATS) expect(Math.abs(got[s] - expected[name].noBuffs[s]), `${s}: got ${got[s]}, sheet ${expected[name].noBuffs[s]}`).toBeLessThanOrEqual(0.01);
  });
});

describe('golden holy-paladin export: every equipped piece is understood', () => {
  const p = load('holy-paladin');
  const at = (pos: string) => p.equipped.find((i) => i.position === pos)!;
  const one = (pos: string) => equippedRating({ ...p, equipped: [{ ...at(pos), gemIds: [], enchantId: null }] }, data).rating;
  const byId = new Map(data.items.map((i) => [i.id, i]));

  it('all 16 slots are counted: nothing ignored (items, gems, enchants)', () => {
    expect(p.equipped).toHaveLength(16);
    expect(equippedRating(p, data).ignored).toEqual([]);
  });

  it.each([
    ['head', 271465, 268229], ['chest', 271468, 268222], ['hands', 271466, 251214],
    ['legs', 271464, 271878], ['back', 271460, 268253], ['feet', 271467, 273777],
  ])('%s (%i) takes its stats from redirected_base_stats %i', (pos, worn, redirect) => {
    const it = at(pos);
    expect([it.itemId, it.statsFrom]).toEqual([worn, redirect]);
    expect(byId.has(worn)).toBe(true); // catalyst off-pieces are in the data too (G2)
    expect(one(pos)).toEqual(itemRating(byId.get(redirect)!.alloc, byId.get(worn)!.slot, it.ilvl, data.scaling));
    expect(one(pos)).not.toEqual(itemRating(byId.get(worn)!.alloc, byId.get(worn)!.slot, it.ilvl, data.scaling));
  });

  it('shoulder redirects to a random-stat raid drop (271444); crafted_stats crit/haste pick its two allocations', () => {
    expect(byId.get(271444)!.randomAlloc).toEqual([4662, 2338]);
    expect(one('shoulder')).toEqual(itemRating({ crit: 4662, haste: 2338 }, 'shoulder', 321, data.scaling));
  });

  it('crafted pieces use the stats of their bonus ids, not the export crafted_stats', () => {
    expect(one('wrist')).toEqual(itemRating({ vers: 3500, haste: 3500 }, 'wrist', 331, data.scaling)); // bonus 8792
    expect(one('waist')).toEqual(itemRating({ mastery: 3500, vers: 3500 }, 'waist', 331, data.scaling)); // bonus 8794
    expect(one('off_hand')).toEqual(itemRating({ crit: 3500, haste: 3500 }, 'off_hand', 337, data.scaling)); // bonus 8790
  });

  it('as bag candidates, the five tier pieces count as tier with their redirect stats', () => {
    const spec = findSpecFor(data, p)!;
    const { candidates, ignored } = bagCandidates(data, spec, { ...p, bags: [] });
    expect(ignored).toEqual([]);
    const tier = candidates.filter((c) => c.isTier && !c.catalyzed).map((c) => c.slot).sort();
    expect(tier).toEqual(['chest', 'hands', 'head', 'legs', 'shoulder']);
    expect(candidates.find((c) => c.slot === 'head' && !c.catalyzed)!.rating).toEqual(one('head'));
  });
});
