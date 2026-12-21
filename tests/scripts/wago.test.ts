import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { classesByRaceBit, parseCsv } from '../../scripts/data/sources/wago';
import type { SeasonData } from '../../src/core/types';

describe('wago.tools CSV', () => {
  it('reads quoted fields with commas, quotes and line breaks', () => {
    const rows = parseCsv('ID,Name_lang,PlayableRaceBit\r\n1,"Human, the ""first""",0\n2,"two\nlines",1\n');
    expect(rows).toEqual([
      { ID: '1', Name_lang: 'Human, the "first"', PlayableRaceBit: '0' },
      { ID: '2', Name_lang: 'two\nlines', PlayableRaceBit: '1' },
    ]);
  });

  it('maps race ids to playable-race bits (+1, as in RACES[].bits) and keeps only classes 1–13', () => {
    const races = parseCsv('ID,PlayableRaceBit\n1,0\n52,16\n70,15\n99,-1\n');
    const cbi = parseCsv('ID,RaceID,ClassID\n1,1,1\n2,1,14\n3,52,13\n4,70,13\n5,99,1\n');
    const m = classesByRaceBit(cbi, races);
    expect([...m.get(1)!]).toEqual([1]);
    expect([...m.get(17)!]).toEqual([13]);
    expect([...m.get(16)!]).toEqual([13]);
    expect(m.size).toBe(3);
  });
});

describe('season races: who can be what (game build of the data)', () => {
  const data = JSON.parse(readFileSync('public/data/midnight-s2/season.json', 'utf8')) as SeasonData;
  const classOf = (name: string) => data.specs.find((s) => s.className === name)!.classId;
  const racesOf = (cls: string) => data.races.filter((r) => r.classIds!.includes(classOf(cls))).map((r) => r.id).sort();
  it('every race has a class list and every spec a race', () => {
    for (const r of data.races) expect(r.classIds?.length, r.id).toBeGreaterThan(0);
    for (const s of data.specs) expect(data.races.some((r) => r.classIds!.includes(s.classId)), s.name).toBe(true);
  });
  it('matches the game: Evoker, Demon Hunter, Druid', () => {
    expect(racesOf('Evoker')).toEqual(['dracthyr']);
    expect(racesOf('Demon Hunter')).toEqual(['blood_elf', 'night_elf', 'void_elf']);
    expect(racesOf('Druid')).toEqual(['haranir', 'highmountain_tauren', 'kul_tiran', 'night_elf', 'tauren', 'troll', 'worgen', 'zandalari_troll']);
  });
});
