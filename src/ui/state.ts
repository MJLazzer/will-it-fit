import { isItemLock } from '../solver/locks';
import type { Position, StatVector, TimeOfDay } from '../core/types';
import { POSITIONS } from '../solver/model';

export interface Inputs {
  mode: 'wishlist' | 'bag';
  specId: number | null;
  raceId: string | null;
  /** Night Elf Touch of Elune: night (+haste) or day (+crit). Ignored for other races. */
  timeOfDay: TimeOfDay;
  loadout: string | null;
  simcText: string | null;
  targets: Partial<StatVector>;
  column: 'noBuffs' | 'withBuffs';
  requireSet: boolean;
  level: number | null;
  /** Wishlist: 'noRaid' gears through M+ (and crafting) only. */
  sources: 'all' | 'noRaid';
  /** Wishlist: Spark of Tides on hand; null = count from the season start. */
  sparks: number | null;
  catalystCharges: number | null;
  locked: Partial<Record<Position, string>>;
  /** Flask / food / weapon oil: null = Auto (the solver picks), NO_BUFF = none, else that buff's id. */
  lockedFlask: number | null;
  lockedFood: number | null;
  lockedOil: number | null;
  /** Raid buffs the group has (spell ids); the rest do not count. */
  raidBuffs: number[];
}

/** "None" in the flask / food / oil choice (no buff has id 0). */
export const NO_BUFF = 0;
/** Raid buffs on by default: Mark of the Wild, Skyfury. Prescience (Augmentation Evoker) is off: few groups have one. */
export const DEFAULT_RAID_BUFFS = [1126, 462854];

export const INPUTS_KEY = 'wsp.inputs';

export function defaultInputs(): Inputs {
  return {
    mode: 'wishlist', specId: null, raceId: null, timeOfDay: 'night', loadout: null, simcText: null,
    targets: {}, column: 'noBuffs', requireSet: true, level: null, sources: 'all', sparks: null,
    catalystCharges: null, locked: {}, lockedFlask: null, lockedFood: null, lockedOil: null,
    raidBuffs: [...DEFAULT_RAID_BUFFS],
  };
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const numOrNull = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const strOrNull = (v: unknown): string | null => (typeof v === 'string' ? v : null);
const bool = (v: unknown, d: boolean): boolean => (typeof v === 'boolean' ? v : d);
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
function masteryPart(v: unknown): Partial<StatVector> {
  const n = isObj(v) ? numOrNull(v.mastery) : null;
  return n === null ? {} : { mastery: clamp(n, 0, 10000) };
}

function statPart(v: unknown, lo: number, hi: number): Partial<StatVector> {
  const out: Partial<StatVector> = {};
  if (!isObj(v)) return out;
  for (const k of ['crit', 'haste', 'mastery', 'vers'] as const) {
    const n = numOrNull(v[k]);
    if (n !== null) out[k] = clamp(n, lo, hi);
  }
  return out;
}

/**
 * One lock per physical item: a later position (display order) that locks the same item as an earlier one, or its
 * catalysed twin (`~cat`), is dropped. Rings and trinkets are pooled in the model, so two positions cannot share an item.
 */
export function dedupeLocks(locked: Partial<Record<Position, string>>, itemKey = (id: string) => (isItemLock(id) ? id.slice(0, -1) : id.replace(/~cat$/, ''))): Partial<Record<Position, string>> {
  const seen = new Set<string>();
  const out: Partial<Record<Position, string>> = {};
  for (const pos of POSITIONS) {
    const id = locked[pos];
    if (id === undefined || seen.has(itemKey(id))) continue;
    seen.add(itemKey(id));
    out[pos] = id;
  }
  return out;
}

/**
 * Lenient: anything unusable falls back to the default for that field. Targets are clamped to 0–100 (mastery 0–10000:
 * Mistweaver shows hundreds of %; the field then checks it against the spec),
 * catalyst charges to a whole number ≥ 0; locks keep known positions, one per item. The level is snapped to a track
 * item level in buildProblem (it needs the season data).
 */
export function sanitizeInputs(raw: unknown): Inputs {
  const d = defaultInputs();
  if (!isObj(raw)) return d;
  const locked: Partial<Record<Position, string>> = {};
  if (isObj(raw.locked)) {
    for (const [k, v] of Object.entries(raw.locked)) if (typeof v === 'string' && (POSITIONS as string[]).includes(k)) locked[k as Position] = v;
  }
  const charges = numOrNull(raw.catalystCharges);
  return {
    mode: raw.mode === 'bag' ? 'bag' : 'wishlist',
    specId: numOrNull(raw.specId),
    raceId: strOrNull(raw.raceId),
    timeOfDay: raw.timeOfDay === 'day' ? 'day' : 'night',
    loadout: strOrNull(raw.loadout),
    simcText: strOrNull(raw.simcText),
    targets: { ...statPart(raw.targets, 0, 100), ...masteryPart(raw.targets) },
    // Old links and storage may carry importance weights; they are dropped (every stat now counts the same).
    column: raw.column === 'withBuffs' ? 'withBuffs' : d.column,
    requireSet: bool(raw.requireSet, d.requireSet),
    level: numOrNull(raw.level),
    sources: raw.sources === 'noRaid' ? 'noRaid' : d.sources,
    sparks: (() => { const v = numOrNull(raw.sparks); return v === null ? null : Math.max(0, Math.floor(v)); })(),
    catalystCharges: charges === null ? null : Math.max(0, Math.floor(charges)),
    locked: dedupeLocks(locked),
    lockedFlask: numOrNull(raw.lockedFlask),
    lockedFood: numOrNull(raw.lockedFood),
    lockedOil: numOrNull(raw.lockedOil),
    raidBuffs: Array.isArray(raw.raidBuffs)
      ? [...new Set(raw.raidBuffs.filter((v): v is number => Number.isInteger(v)))]
      : [...DEFAULT_RAID_BUFFS],
  };
}

function toBase64Url(s: string): string {
  const bytes = new TextEncoder().encode(s);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function fromBase64Url(s: string): string {
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}

/** URL-hash form: base64url JSON, without simcText (too large, private). */
export function encodeInputs(i: Inputs): string {
  const { simcText: _omit, ...rest } = i;
  return toBase64Url(JSON.stringify(rest));
}

/** Null when the string is not a decodable inputs object. */
export function tryDecodeInputs(s: string): Inputs | null {
  try {
    const raw = JSON.parse(fromBase64Url(s.replace(/^#/, '')));
    if (!isObj(raw)) return null;
    return { ...sanitizeInputs(raw), simcText: null };
  } catch { return null; }
}

export function decodeInputs(s: string): Inputs {
  return tryDecodeInputs(s) ?? defaultInputs();
}

export function saveInputs(i: Inputs): void {
  try { localStorage.setItem(INPUTS_KEY, JSON.stringify(i)); } catch { /* quota or unavailable */ }
}

export function loadInputs(): Inputs {
  try {
    const s = localStorage.getItem(INPUTS_KEY);
    return s ? sanitizeInputs(JSON.parse(s)) : defaultInputs();
  } catch { return defaultInputs(); }
}
