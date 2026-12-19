import { describe, it, expect, vi, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { loadSeason } from '../../src/data/load';

const season = JSON.parse(readFileSync('tests/fixtures/season.min.json', 'utf8'));
const mockFetch = (files: Record<string, unknown>) =>
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    const key = Object.keys(files).find((k) => url.endsWith(k));
    return key ? { ok: true, status: 200, json: async () => files[key] } : { ok: false, status: 404, json: async () => ({}) };
  }));
afterEach(() => vi.unstubAllGlobals());

describe('loadSeason', () => {
  it('loads the current season', async () => {
    mockFetch({ 'data/index.json': { current: 's', seasons: [{ id: 's', path: 's/season.json' }] }, 'data/s/season.json': season });
    const d = await loadSeason();
    expect(d.meta.season).toBe('test-s1');
  });
  it('throws with the error list on invalid data', async () => {
    mockFetch({ 'data/index.json': { current: 's', seasons: [{ id: 's', path: 's/season.json' }] }, 'data/s/season.json': { items: [] } });
    await expect(loadSeason()).rejects.toThrow(/invalid season data/i);
  });
});

describe('previous season gear (read-only)', () => {
  it('Season 1 drops are known but never planned', async () => {
    const { readFileSync } = await import('node:fs');
    const d = JSON.parse(readFileSync('public/data/midnight-s2/season.json', 'utf8')) as { items: { id: number; name: string; sources: unknown[] }[] };
    const byId = new Map(d.items.map((i) => [i.id, i]));
    // Voidbreaker's Leyline Nexi (Season 1 tier), Bond of Light (Season 1 ring) and Platinum Star Band (Algeth'ar Academy,
    // a legacy dungeon of the Season 1 Mythic+ pool): readable from an export, no source.
    for (const id of [250058, 249369, 193708]) expect(byId.get(id)?.sources).toEqual([]);
    // An item from no listed source stays unknown (Thunderfury).
    expect(byId.has(19019)).toBe(false);
  });
});
