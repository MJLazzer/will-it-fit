import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { wornItemInfo } from '../../src/core/candidates';
import { parseSimc } from '../../src/core/simc';
import type { SeasonData } from '../../src/core/types';

const data = JSON.parse(readFileSync('public/data/midnight-s2/season.json', 'utf8')) as SeasonData;
const profile = parseSimc(readFileSync('tests/golden/holy-paladin.simc.txt', 'utf8'));
const at = (pos: string) => profile.equipped.find((i) => i.position === pos)!;

describe('wornItemInfo', () => {
  it('worn info rates a redirected catalysed piece from its base item (in-game tooltip: +201 Critical Strike)', () => {
    const info = wornItemInfo(at('legs'), data);
    expect(info.rating).toEqual({ crit: 201, haste: 0, mastery: 0, vers: 0 });
    expect(info.enchant).not.toBeNull();
  });
  it('unknown item gives no rating', () => {
    expect(wornItemInfo({ ...at('legs'), itemId: 1, statsFrom: undefined }, data).rating).toBeNull();
  });
  it('sum of every worn item equals equippedRating', async () => {
    const { equippedRating } = await import('../../src/core/candidates');
    const total = { crit: 0, haste: 0, mastery: 0, vers: 0 };
    for (const it of profile.equipped) {
      const i = wornItemInfo(it, data);
      for (const s of ['crit', 'haste', 'mastery', 'vers'] as const) {
        total[s] += (i.rating?.[s] ?? 0) + i.gems.reduce((a, g) => a + (g.rating[s] ?? 0), 0) + (i.enchant?.rating[s] ?? 0);
      }
    }
    expect(total).toEqual(equippedRating(profile, data).rating);
  });
});
