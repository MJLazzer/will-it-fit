import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import type { SeasonData } from '../../src/core/types';

const data = JSON.parse(readFileSync('public/data/midnight-s2/season.json', 'utf8')) as SeasonData;
const dungeons = new Set(data.items.flatMap((i) => i.sources.filter((s) => s.kind === 'dungeon').map((s) => s.name)));

describe('season sources', () => {
  it('only dungeons of the current Mythic+ rotation (last season\'s heroic-only ones are gone)', () => {
    for (const old of ['Nexus-Point Xenas', "Magisters' Terrace", 'Windrunner Spire', 'Maisara Caverns']) expect(dungeons.has(old), old).toBe(false);
    expect(dungeons.size).toBe(8);
    for (const i of data.items) for (const s of i.sources) if (s.kind === 'dungeon') expect(s.maxIlvl, `${i.name} ${s.name}`).toBe(321);
  });
  it('their items stay readable from an export, with no plannable source', () => {
    const it = data.items.find((i) => i.name === 'Omission of Light');
    expect(it).toBeDefined();
    expect(it!.sources).toEqual([]);
  });
  it('the last two Mythic raid bosses drop 344', () => {
    const top = data.items.flatMap((i) => i.sources).filter((s) => s.maxIlvl === 344);
    expect(new Set(top.map((s) => s.boss))).toEqual(new Set(['The Coiled Altar', "Ula'tek"]));
    expect(data.scaling.budget[344]).toBeDefined();
  });
});
