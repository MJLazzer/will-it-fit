import type { SeasonData } from '../core/types';
import { validateSeasonData } from './validate';

interface SeasonIndex { current: string; seasons: { id: string; path: string }[]; }

async function getJson(url: string): Promise<unknown> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`failed to fetch ${url}: HTTP ${res.status}`);
  return res.json();
}

/** Fetch index.json, then the current season, and validate it. Throws with the error list. */
export async function loadSeason(): Promise<SeasonData> {
  const base = `${import.meta.env.BASE_URL}data/`;
  const index = (await getJson(`${base}index.json`)) as SeasonIndex;
  const entry = index.seasons.find((s) => s.id === index.current);
  if (!entry) throw new Error(`current season "${index.current}" not listed in index.json`);
  const result = validateSeasonData(await getJson(`${base}${entry.path}`));
  if (!result.ok) throw new Error(`invalid season data:\n${result.errors.join('\n')}`);
  return result.data;
}
