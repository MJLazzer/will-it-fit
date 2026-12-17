import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Raw downloads are cached here (gitignored). Delete the folder or pass --refresh to re-download. */
export const CACHE_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', '.cache');
const REFRESH = process.argv.includes('--refresh');

/** Download `url` once into `.cache/<name>` and return its text. */
export async function cachedText(name: string, url: string): Promise<string> {
  const file = join(CACHE_DIR, name);
  if (!REFRESH && existsSync(file)) return readFileSync(file, 'utf8');
  console.log(`  downloading ${url}`);
  const res = await fetch(url, { headers: { 'User-Agent': 'wow-stat-planner data pipeline' } });
  if (!res.ok) throw new Error(`GET ${url}: HTTP ${res.status}`);
  const text = await res.text();
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
  return text;
}
