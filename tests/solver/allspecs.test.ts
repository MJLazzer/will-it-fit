// Slow (about 10 s): builds and solves one wishlist problem for every spec in the real season data.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { buildProblem } from '../../src/ui/problem';
import { defaultInputs } from '../../src/ui/state';
import { solve } from '../../src/solver/solve';
import { POSITIONS } from '../../src/solver/model';
import type { SeasonData, SpecDef } from '../../src/core/types';

const data = JSON.parse(readFileSync('public/data/midnight-s2/season.json', 'utf8')) as SeasonData;

/** A race the class can actually be (Evokers are Dracthyr; Demon Hunters are elves). */
const raceFor = (spec: SpecDef) => (spec.className === 'Evoker' ? 'dracthyr' : spec.className === 'Demon Hunter' ? 'night_elf' : 'human');

describe('every spec: wishlist buildProblem → solve (slow)', () => {
  it('the data has specs and the races used', () => {
    expect(data.specs.length).toBeGreaterThan(30);
    for (const r of ['human', 'dracthyr', 'night_elf']) expect(data.races.some((x) => x.id === r)).toBe(true);
  });
  for (const spec of data.specs) {
    it(`${spec.className} / ${spec.name}`, async () => {
      const built = buildProblem({ ...defaultInputs(), specId: spec.id, raceId: raceFor(spec), targets: { crit: 25, haste: 20, mastery: 30 } }, data, null);
      if ('error' in built) throw new Error(`buildProblem: ${built.error}`);
      const r = await solve(built.problem, { timeLimitSec: 5 });
      expect(['optimal', 'time_limit']).toContain(r.status);
      // Every position but the off hand is filled.
      for (const pos of POSITIONS) if (pos !== 'off_hand') expect(r.picks[pos], pos).toBeDefined();
      const main = r.picks.main_hand!.candidate;
      if (main.slot === 'two_hand' && !spec.weapons.titansGrip) expect(r.picks.off_hand).toBeUndefined();
      if (main.slot === 'two_hand') expect(spec.weapons.twoHand || spec.weapons.titansGrip).toBe(true);
      const off = r.picks.off_hand?.candidate;
      if (off?.slot === 'main_hand') expect(spec.weapons.dualWield).toBe(true);
      if (off?.slot === 'two_hand') expect(spec.weapons.titansGrip).toBe(true);
    }, 30000);
  }
});
