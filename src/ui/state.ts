import type { Position, StatVector } from '../core/types';

export interface Inputs {
  mode: 'wishlist' | 'bag';
  specId: number | null;
  raceId: string | null;
  loadout: string | null;
  simcText: string | null;
  targets: Partial<StatVector>;
  weights: Partial<StatVector>;
  column: 'noBuffs' | 'withBuffs';
  requireSet: boolean;
  level: number | null;
  countVault: boolean;
  catalystCharges: number | null;
  locked: Partial<Record<Position, string>>;
  lockedFlask: number | null;
  lockedFood: number | null;
}

export const INPUTS_KEY = 'wsp.inputs';

export function defaultInputs(): Inputs {
  return {
    mode: 'wishlist', specId: null, raceId: null, loadout: null, simcText: null,
    targets: {}, weights: {}, column: 'withBuffs', requireSet: true, level: null,
    countVault: true, catalystCharges: null, locked: {}, lockedFlask: null, lockedFood: null,
  };
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const numOrNull = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const strOrNull = (v: unknown): string | null => (typeof v === 'string' ? v : null);
const bool = (v: unknown, d: boolean): boolean => (typeof v === 'boolean' ? v : d);
function statPart(v: unknown): Partial<StatVector> {
  const out: Partial<StatVector> = {};
  if (!isObj(v)) return out;
  for (const k of ['crit', 'haste', 'mastery', 'vers'] as const) {
    const n = numOrNull(v[k]);
    if (n !== null) out[k] = n;
  }
  return out;
}

/** Lenient: anything unusable falls back to the default for that field. */
export function sanitizeInputs(raw: unknown): Inputs {
  const d = defaultInputs();
  if (!isObj(raw)) return d;
  const locked: Partial<Record<Position, string>> = {};
  if (isObj(raw.locked)) for (const [k, v] of Object.entries(raw.locked)) if (typeof v === 'string') locked[k as Position] = v;
  return {
    mode: raw.mode === 'bag' ? 'bag' : 'wishlist',
    specId: numOrNull(raw.specId),
    raceId: strOrNull(raw.raceId),
    loadout: strOrNull(raw.loadout),
    simcText: strOrNull(raw.simcText),
    targets: statPart(raw.targets),
    weights: statPart(raw.weights),
    column: raw.column === 'noBuffs' ? 'noBuffs' : d.column,
    requireSet: bool(raw.requireSet, d.requireSet),
    level: numOrNull(raw.level),
    countVault: bool(raw.countVault, d.countVault),
    catalystCharges: numOrNull(raw.catalystCharges),
    locked,
    lockedFlask: numOrNull(raw.lockedFlask),
    lockedFood: numOrNull(raw.lockedFood),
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
