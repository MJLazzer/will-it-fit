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
