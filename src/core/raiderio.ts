/**
 * Raider.IO character import. The public API (`/api/v1/characters/profile?fields=gear,talents`, no key) returns the
 * worn gear and the talent loadout of any character it has crawled. The answer is turned into the text the SimC addon
 * writes, so everything built on a SimC export (current %, compare, owned items, locks) works the same.
 *
 * What it lacks next to the addon: bags and banks, `crafted_stats` (a crafted piece's stats come from its bonus ids
 * only) and `redirected_base_stats` (a catalysed piece counts with the tier item's own stats).
 */

export const RIO_REGIONS = ['eu', 'us', 'kr', 'tw'] as const;
export type RioRegion = (typeof RIO_REGIONS)[number];

export interface RioCharacterRef { region: RioRegion; realm: string; name: string; }

export class RioError extends Error {
  constructor(public readonly code: 'bad_input' | 'not_found' | 'no_gear' | 'network', message: string) {
    super(message);
    this.name = 'RioError';
  }
}

/** A realm as Raider.IO's URLs spell it: lower case, spaces to dashes, apostrophes dropped ("Argent Dawn" → argent-dawn). */
export const realmSlug = (realm: string) =>
  realm.trim().toLowerCase().replace(/['’]/g, '').replace(/\s+/g, '-');

/**
 * Reads a Raider.IO character link (`https://raider.io/characters/eu/sylvanas/Name`, also on raiderio.com, with or without the scheme, query,
 * a site language (`/uk/characters/...`) or a trailing path), or "region/realm/name". Null when it is neither.
 */
export function parseRioLink(text: string): RioCharacterRef | null {
  const s = text.trim().replace(/^https?:\/\//i, '').replace(/^(www\.)?raider(\.)?io(\.com)?\//i, '')
    .replace(/^[a-z]{2}(-[a-z]{2})?\/(?=characters\/)/i, '').replace(/^characters\//i, '');
  const parts = s.split(/[?#]/)[0].split('/').filter(Boolean).map((p) => { try { return decodeURIComponent(p); } catch { return p; } });
  if (parts.length < 3) return null;
  const region = parts[0].toLowerCase();
  if (!(RIO_REGIONS as readonly string[]).includes(region)) return null;
  const realm = realmSlug(parts[1]);
  const name = parts[2].trim();
  if (!realm || !name) return null;
  return { region: region as RioRegion, realm, name };
}

export const rioProfileUrl = (c: RioCharacterRef) =>
  `https://raider.io/api/v1/characters/profile?region=${c.region}&realm=${encodeURIComponent(c.realm)}&name=${encodeURIComponent(c.name)}&fields=gear,talents`;

export const rioPageUrl = (c: RioCharacterRef) =>
  `https://raiderio.com/characters/${c.region}/${encodeURIComponent(c.realm)}/${encodeURIComponent(c.name)}`;

interface RioItem {
  item_id: number;
  item_level: number;
  name?: string;
  enchant?: number;
  gems?: number[];
  bonuses?: number[];
}

export interface RioProfile {
  name: string;
  race: string;
  class: string;
  active_spec_name: string;
  region?: string;
  realm?: string;
  gear?: { updated_at?: string; items?: Record<string, RioItem> };
  talentLoadout?: { loadout_text?: string };
}

/** Raider.IO's gear keys → the addon's slot names. Shirt and tabard never matter for stats. */
const SLOTS: Record<string, string> = {
  head: 'head', neck: 'neck', shoulder: 'shoulder', back: 'back', chest: 'chest', wrist: 'wrist', hands: 'hands',
  waist: 'waist', legs: 'legs', feet: 'feet', finger1: 'finger1', finger2: 'finger2', trinket1: 'trinket1',
  trinket2: 'trinket2', mainhand: 'main_hand', offhand: 'off_hand',
};

/** "Death Knight" → deathknight, "Beast Mastery" → beast_mastery, "Night Elf" → night_elf: the addon's spelling. */
const token = (s: string, sep: string) => s.trim().toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9]+/g, sep).replace(/^_+|_+$/g, '');

const posInts = (xs: unknown): number[] =>
  Array.isArray(xs) ? xs.filter((n): n is number => Number.isInteger(n) && n > 0) : [];

const REF_LINE = /^#\s*raider\.io:\s*(\S+\/\S+\/\S+)\s*$/m;

/** The character a converted text came from (its `# raider.io: region/realm/name` line), or null for a real SimC export. */
export function rioRefFromSimc(text: string | null): RioCharacterRef | null {
  const m = text ? REF_LINE.exec(text) : null;
  return m ? parseRioLink(m[1]) : null;
}

/**
 * The profile as SimC addon text: class, spec, race, talents, then one `# Name (ilvl)` + item line per worn slot.
 * With `ref`, a `# raider.io:` line records which character it was, so the page can show it again.
 */
export function rioToSimc(p: RioProfile, ref?: RioCharacterRef): string {
  const items = p.gear?.items ?? {};
  const lines = [
    `# Imported from Raider.IO${p.gear?.updated_at ? ` (gear seen ${p.gear.updated_at})` : ''}`,
    ...(ref ? [`# raider.io: ${ref.region}/${encodeURIComponent(ref.realm)}/${encodeURIComponent(ref.name)}`] : []),
    `${token(p.class, '')}="${p.name.replace(/"/g, '')}"`,
    `spec=${token(p.active_spec_name, '_')}`,
    `race=${token(p.race, '_')}`,
  ];
  const talents = p.talentLoadout?.loadout_text?.trim();
  if (talents) lines.push(`talents=${talents}`);
  lines.push('');
  for (const [key, slot] of Object.entries(SLOTS)) {
    const it = items[key];
    if (!it || !Number.isInteger(it.item_id) || it.item_id <= 0) continue;
    const opts = [`id=${it.item_id}`];
    if (Number.isInteger(it.enchant) && it.enchant! > 0) opts.push(`enchant_id=${it.enchant}`);
    const gems = posInts(it.gems);
    if (gems.length) opts.push(`gem_id=${gems.join('/')}`);
    const bonuses = posInts(it.bonuses);
    if (bonuses.length) opts.push(`bonus_id=${bonuses.join('/')}`);
    lines.push(`# ${(it.name ?? '').replace(/[\r\n]/g, ' ')} (${Number(it.item_level) || 0})`);
    lines.push(`${slot}=,${opts.join(',')}`);
  }
  return lines.join('\n') + '\n';
}

/** Fetches one character from Raider.IO; RioError says what went wrong in a way the page can show. */
export async function fetchRioProfile(c: RioCharacterRef, fetchFn: typeof fetch = fetch): Promise<RioProfile> {
  let res: Response;
  try { res = await fetchFn(rioProfileUrl(c), { headers: { Accept: 'application/json' } }); } catch (e) {
    throw new RioError('network', e instanceof Error ? e.message : String(e));
  }
  let body: unknown = null;
  try { body = await res.json(); } catch { /* not JSON */ }
  if (!res.ok) {
    const msg = (body as { message?: string } | null)?.message ?? `HTTP ${res.status}`;
    // 400 is what Raider.IO answers for an unknown character or realm.
    throw new RioError(res.status === 400 || res.status === 404 ? 'not_found' : 'network', msg);
  }
  const p = body as RioProfile;
  if (!p || typeof p.class !== 'string' || !p.gear?.items || Object.keys(p.gear.items).length === 0) {
    throw new RioError('no_gear', 'Raider.IO has no gear for this character');
  }
  return p;
}
