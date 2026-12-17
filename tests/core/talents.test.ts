import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { decodeLoadout, statTalentRanks, LoadoutError } from '../../src/core/talents';
import type { SeasonData, SpecDef } from '../../src/core/types';

const data = JSON.parse(readFileSync('public/data/midnight-s2/season.json', 'utf8')) as SeasonData;
const fixture = (n: string) => readFileSync(`tests/fixtures/talents/${n}`, 'utf8').trim();
const warriorOrder = data.talentNodeOrder[1];
const decodeWarrior = (s: string) => decodeLoadout(s, warriorOrder, data.talentMaxRanks);

// Real in-game export strings (Icy Veins / Method Fury Warrior Slayer builds, patch 12.1.7).
// Picks below were checked by name against SimC trait_data.inc.
describe('decodeLoadout with real strings', () => {
  it('Icy Veins Fury Slayer: spec, stat talents, spot checks', () => {
    const { specId, ranks } = decodeWarrior(fixture('fury-slayer-icyveins.txt'));
    expect(specId).toBe(72);
    expect(ranks[90360]).toBe(2); // Wild Strikes (haste)
    expect(ranks[90381]).toBe(2); // Cruel Strikes (crit)
    expect(ranks[90392]).toBe(1); // Bloodthirst
    expect(ranks[110412]).toBe(4); // Rampaging Berserker (tiered node, 4 ranks)
    expect(ranks[90332]).toBe(1); // Second Wind (only in this build)
    expect(ranks[90375]).toBeUndefined(); // Shockwave (only in the Method build)
    expect(Object.keys(ranks)).toHaveLength(75);
  });

  it('Method Fury Slayer: differs where the builds differ', () => {
    const { specId, ranks } = decodeWarrior(fixture('fury-slayer-method.txt'));
    expect(specId).toBe(72);
    expect(ranks[90360]).toBe(2);
    expect(ranks[90381]).toBe(2);
    expect(ranks[90375]).toBe(1); // Shockwave
    expect(ranks[90332]).toBeUndefined();
  });

  it('every decoded rank is within the node max rank', () => {
    for (const f of ['fury-slayer-icyveins.txt', 'fury-slayer-method.txt']) {
      const { ranks } = decodeWarrior(fixture(f));
      for (const [id, r] of Object.entries(ranks)) {
        expect(r).toBeGreaterThanOrEqual(1);
        expect(r).toBeLessThanOrEqual(data.talentMaxRanks[+id]);
      }
    }
  });

  it('statTalentRanks keeps only the spec stat talents', () => {
    const { ranks } = decodeWarrior(fixture('fury-slayer-icyveins.txt'));
    const fury = data.specs.find(s => s.id === 72)!;
    expect(statTalentRanks(ranks, fury)).toEqual({ 90360: 2, 90381: 2 });
  });
});

// Test-only encoder following the documented layout, to cover paths the real strings lack.
const ALPHA = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
function encode(version: number, specId: number, nodes: Array<'none' | 'granted' | 'max' | { rank: number } | { choice: number }>): string {
  const bits: number[] = [];
  const put = (n: number, v: number) => { for (let i = 0; i < n; i++) bits.push((v >> i) & 1); };
  put(8, version); put(16, specId); put(128, 0);
  for (const n of nodes) {
    if (n === 'none') { put(1, 0); continue; }
    put(1, 1);
    if (n === 'granted') { put(1, 0); continue; }
    put(1, 1);
    if (n === 'max') { put(1, 0); put(1, 0); continue; }
    if ('rank' in n) { put(1, 1); put(6, n.rank); put(1, 0); continue; }
    put(1, 0); put(1, 1); put(2, n.choice);
  }
  while (bits.length % 6) bits.push(0);
  let s = '';
  for (let i = 0; i < bits.length; i += 6) s += ALPHA[bits.slice(i, i + 6).reduce((a, b, j) => a | (b << j), 0)];
  return s;
}

describe('decodeLoadout node encodings', () => {
  const order = [10, 11, 12, 13, 14];
  const max = { 10: 1, 11: 3, 12: 2, 13: 1, 14: 4 };
  it('handles none / granted / max / partial / choice', () => {
    const s = encode(2, 262, ['none', { rank: 2 }, 'granted', { choice: 1 }, 'max']);
    expect(decodeLoadout(s, order, max)).toEqual({ specId: 262, ranks: { 11: 2, 12: 1, 13: 1, 14: 4 }, choices: { 13: 1 } });
  });
  it('rejects a partial rank above the node maximum', () => {
    const s = encode(2, 262, ['none', { rank: 5 }]);
    expect(() => decodeLoadout(s, order, max)).toThrow(LoadoutError);
  });
});

describe('decodeLoadout errors', () => {
  it('garbage string', () => {
    expect(() => decodeWarrior('not a loadout!!')).toThrow(LoadoutError);
    expect(() => decodeWarrior('')).toThrow(LoadoutError);
    expect(() => decodeWarrior('CgEA')).toThrow(LoadoutError);
  });
  it('unknown version', () => {
    expect(() => decodeLoadout(encode(1, 72, []), [], {})).toThrow(/version/);
  });
  it('truncated body', () => {
    const s = fixture('fury-slayer-icyveins.txt').slice(0, 60);
    expect(() => decodeWarrior(s)).toThrow(LoadoutError);
  });
});

describe('statTalentRanks: choice and tiered nodes (SimC parse_traits_hash)', () => {
  const spec = (statTalents: SpecDef['statTalents']) => ({ statTalents }) as SpecDef;
  it('a choice-node stat talent counts only when its entry index was chosen', () => {
    const sp = spec([{ nodeId: 5, perRankPct: { vers: 3 }, choiceIndex: 1 }]);
    expect(statTalentRanks({ 5: 1 }, sp, { 5: 1 })).toEqual({ 5: 1 });
    expect(statTalentRanks({ 5: 1 }, sp, { 5: 0 })).toEqual({});
    // A granted (not purchased) choice node has no index bits: SimC keeps the node's first entry (index 0).
    expect(statTalentRanks({ 5: 1 }, sp, {})).toEqual({});
    expect(statTalentRanks({ 5: 1 }, spec([{ nodeId: 5, perRankPct: { vers: 3 }, choiceIndex: 0 }]), {})).toEqual({ 5: 1 });
  });
  it('a tiered-node entry gets the node ranks left after the entries before it, up to its own max', () => {
    // Wild Guardian: entries of 1, 2, 1 ranks; the mastery entry is the second (offset 1, max 2).
    const sp = spec([{ nodeId: 9, perRankPct: { mastery: 3 }, tier: { offset: 1, max: 2 } }]);
    expect(statTalentRanks({ 9: 1 }, sp)).toEqual({});
    expect(statTalentRanks({ 9: 2 }, sp)).toEqual({ 9: 1 });
    expect(statTalentRanks({ 9: 4 }, sp)).toEqual({ 9: 2 });
  });
});

describe('real Guardian loadout (golden #2)', () => {
  it('Wild Guardian rank 4 gives its mastery entry 2 ranks', () => {
    const l = readFileSync('tests/golden/guardian-druid.simc.txt', 'utf8').match(/^talents=(.+)$/m)![1].trim();
    const guardian = data.specs.find((s) => s.id === 104)!;
    const d = decodeLoadout(l, data.talentNodeOrder[11], data.talentMaxRanks);
    expect(d.ranks[110431]).toBe(4);
    expect(statTalentRanks(d.ranks, guardian, d.choices)).toEqual({ 110431: 2 });
  });
});
