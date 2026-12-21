/**
 * Game client tables (DB2) as CSV from wago.tools (no API key needed), pinned to one client build:
 * https://wago.tools/db2/<Table>/csv?build=<version>
 * Used for which races can play which class (CharBaseInfo, mapped through ChrRaces.PlayableRaceBit).
 * The build is the SimC client data version, so these rows match the rest of season.json, not a newer PTR.
 */
import { cachedText } from './cache';

/** RFC 4180 CSV: quoted fields may hold commas, doubled quotes and line breaks. First row = header. */
export function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = [];
  let row: string[] = [], field = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.length > 1 || row[0] !== '') rows.push(row);
      row = [];
    } else field += c;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  const [head, ...body] = rows;
  if (!head) return [];
  return body.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ''])));
}

/** Player classes are 1–13 (14 Adventurer and 15 Traveler are not playable classes). */
export const MAX_CLASS_ID = 13;

/**
 * Class ids each playable-race bit can play, from CharBaseInfo (RaceID, ClassID) and ChrRaces (ID, PlayableRaceBit).
 * Keys are PlayableRaceBit + 1, the same numbering as `RACES[].bits` in season-config.
 */
export function classesByRaceBit(charBaseInfo: Record<string, string>[], chrRaces: Record<string, string>[]): Map<number, Set<number>> {
  const bitOf = new Map<number, number>();
  for (const r of chrRaces) {
    const bit = Number(r.PlayableRaceBit);
    if (r.ID !== '' && Number.isInteger(bit) && bit >= 0) bitOf.set(Number(r.ID), bit + 1);
  }
  const out = new Map<number, Set<number>>();
  for (const r of charBaseInfo) {
    const bit = bitOf.get(Number(r.RaceID));
    const cls = Number(r.ClassID);
    if (bit === undefined || !Number.isInteger(cls) || cls < 1 || cls > MAX_CLASS_ID) continue;
    if (!out.has(bit)) out.set(bit, new Set());
    out.get(bit)!.add(cls);
  }
  return out;
}

export async function loadRaceClasses(build: string): Promise<Map<number, Set<number>>> {
  const get = (table: string) => cachedText(`wago/${table}-${build}.csv`, `https://wago.tools/db2/${table}/csv?build=${encodeURIComponent(build)}`);
  const cbi = parseCsv(await get('CharBaseInfo'));
  const races = parseCsv(await get('ChrRaces'));
  if (!cbi.length || !('RaceID' in cbi[0]) || !('ClassID' in cbi[0])) throw new Error(`wago CharBaseInfo ${build}: unexpected CSV`);
  if (!races.length || !('PlayableRaceBit' in races[0])) throw new Error(`wago ChrRaces ${build}: unexpected CSV`);
  return classesByRaceBit(cbi, races);
}
