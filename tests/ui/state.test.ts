// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import { defaultInputs, encodeInputs, decodeInputs, saveInputs, loadInputs } from '../../src/ui/state';

describe('inputs state', () => {
  afterEach(() => localStorage.clear());
  it('defaults', () => {
    const d = defaultInputs();
    expect(d.column).toBe('withBuffs');
    expect(d.requireSet).toBe(true);
    expect(d.countVault).toBe(true);
    expect(d.mode).toBe('wishlist');
  });
  it('round-trips without simcText', () => {
    const x = { ...defaultInputs(), mode: 'bag' as const, specId: 269, raceId: 'human', loadout: 'ABC', simcText: 'secret bag text',
      targets: { crit: 30.5, vers: 12 }, weights: { haste: 2 }, level: 639, catalystCharges: 3,
      locked: { finger1: 'x', trinket2: 'Ünïcode ✓' }, lockedFlask: 5, lockedFood: null, requireSet: false };
    const { simcText: _s, ...rest } = x;
    const back = decodeInputs(encodeInputs(x));
    expect(back).toEqual({ ...rest, simcText: null });
    expect(encodeInputs(x)).not.toContain('secret');
    expect(encodeInputs(x)).toMatch(/^[A-Za-z0-9_-]*$/);
  });
  it('garbage gives defaults', () => {
    expect(decodeInputs('garbage')).toEqual(defaultInputs());
    expect(decodeInputs('')).toEqual(defaultInputs());
    expect(decodeInputs(btoa('[1,2]'))).toEqual(defaultInputs());
  });
  it('save/load via localStorage', () => {
    expect(loadInputs()).toEqual(defaultInputs());
    const x = { ...defaultInputs(), specId: 7, simcText: 'bags' };
    saveInputs(x);
    expect(loadInputs()).toEqual(x);
    localStorage.setItem('wsp.inputs', '{bad');
    expect(loadInputs()).toEqual(defaultInputs());
  });
});

import { tryDecodeInputs, sanitizeInputs } from '../../src/ui/state';

describe('tryDecodeInputs / sanitizeInputs', () => {
  it('tryDecodeInputs returns null on failure', () => {
    expect(tryDecodeInputs('garbage')).toBeNull();
    expect(tryDecodeInputs('')).toBeNull();
    expect(tryDecodeInputs(btoa('[1]'))).toBeNull();
    expect(tryDecodeInputs(encodeInputs(defaultInputs()))).toEqual(defaultInputs());
  });
  it('fills missing fields with defaults', () => {
    expect(sanitizeInputs({ specId: 5 })).toEqual({ ...defaultInputs(), specId: 5 });
    expect(sanitizeInputs(null)).toEqual(defaultInputs());
    expect(sanitizeInputs('x')).toEqual(defaultInputs());
  });
  it('rejects wrong types per field', () => {
    const r = sanitizeInputs({ mode: 'x', specId: '5', raceId: 3, targets: { crit: '30', haste: 12, foo: 1 }, weights: [1],
      column: 7, requireSet: 'yes', level: NaN, countVault: null, catalystCharges: {}, lockedFlask: 'a' });
    expect(r).toEqual({ ...defaultInputs(), targets: { haste: 12 } });
  });
  it('drops non-string locked values', () => {
    expect(sanitizeInputs({ locked: { head: 'a', neck: 5, finger1: null, trinket1: 'b' } }).locked).toEqual({ head: 'a', trinket1: 'b' });
    expect(sanitizeInputs({ locked: 'x' }).locked).toEqual({});
  });
  it('tolerates old shape with extra keys', () => {
    expect(sanitizeInputs({ mode: 'bag', legacy: true }).mode).toBe('bag');
  });
});
