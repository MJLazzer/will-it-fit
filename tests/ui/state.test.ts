// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import { defaultInputs, encodeInputs, decodeInputs, saveInputs, loadInputs } from '../../src/ui/state';

describe('inputs state', () => {
  afterEach(() => localStorage.clear());
  it('defaults', () => {
    const d = defaultInputs();
    expect(d.column).toBe('noBuffs');
    expect(d.sources).toBe('all');
    expect(d.sparks).toBeNull();
    expect(d.requireSet).toBe(true);
    expect('countVault' in d).toBe(false);
    expect(d.column).toBe('noBuffs');
    expect(d.mode).toBe('wishlist');
  });
  it('round-trips without simcText', () => {
    const x = { ...defaultInputs(), mode: 'bag' as const, specId: 269, raceId: 'human', loadout: 'ABC', simcText: 'secret bag text',
      targets: { crit: 30.5, vers: 12 }, level: 639, catalystCharges: 3,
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

describe('sanitizeInputs: clamps hash / storage values', () => {
  it('clamps targets to 0–100, mastery to 0–10000 (Mistweaver shows hundreds of %)', () => {
    const r = sanitizeInputs({ targets: { crit: -5, haste: 250, mastery: 30 } });
    expect(r.targets).toEqual({ crit: 0, haste: 100, mastery: 30 });
    expect(sanitizeInputs({ targets: { mastery: 851.49 } }).targets).toEqual({ mastery: 851.49 });
    expect(sanitizeInputs({ targets: { mastery: 1e6 } }).targets).toEqual({ mastery: 10000 });
  });
  it('catalyst charges become a whole number ≥ 0', () => {
    expect(sanitizeInputs({ catalystCharges: -3 }).catalystCharges).toBe(0);
    expect(sanitizeInputs({ catalystCharges: 2.7 }).catalystCharges).toBe(2);
    expect(sanitizeInputs({ catalystCharges: 4 }).catalystCharges).toBe(4);
  });
  it('drops unknown lock positions and a second lock of the same item (pooled rings / trinkets)', () => {
    expect(sanitizeInputs({ locked: { finger1: 'w:5', finger2: 'w:5', trinket1: 'w:7', trinket2: 'w:7~cat', bogus: 'w:1' } }).locked)
      .toEqual({ finger1: 'w:5', trinket1: 'w:7' });
    expect(sanitizeInputs({ locked: { finger1: 'w:5', finger2: 'w:6' } }).locked).toEqual({ finger1: 'w:5', finger2: 'w:6' });
  });
});

describe('timeOfDay (Touch of Elune)', () => {
  it('defaults to night, keeps day, anything else is night', () => {
    expect(defaultInputs().timeOfDay).toBe('night');
    expect(sanitizeInputs({ timeOfDay: 'day' }).timeOfDay).toBe('day');
    expect(sanitizeInputs({ timeOfDay: 'noon' }).timeOfDay).toBe('night');
    expect(sanitizeInputs({}).timeOfDay).toBe('night');
  });
});

describe('item locks in state', () => {
  it('item lock survives hash and storage round-trip', () => {
    const x = { ...defaultInputs(), locked: { trinket1: 'w:5*', head: 'b:3*' } };
    expect(decodeInputs(encodeInputs(x)).locked).toEqual({ trinket1: 'w:5*', head: 'b:3*' });
    saveInputs(x);
    expect(loadInputs().locked).toEqual({ trinket1: 'w:5*', head: 'b:3*' });
  });
  it('dedupeLocks collapses an item lock and an exact lock of the same item', () => {
    expect(sanitizeInputs({ locked: { trinket1: 'w:5*', trinket2: 'w:5' } }).locked).toEqual({ trinket1: 'w:5*' });
    expect(sanitizeInputs({ locked: { trinket1: 'w:5*', trinket2: 'w:55' } }).locked).toEqual({ trinket1: 'w:5*', trinket2: 'w:55' });
  });
});

describe('Great Vault option is gone', () => {
  it('old saved countVault is dropped', () => expect('countVault' in sanitizeInputs({ countVault: true })).toBe(false));
});

describe('importance is gone', () => {
  it('old saved weights are dropped', () => {
    expect('weights' in sanitizeInputs({ weights: { crit: 3 } })).toBe(false);
    expect('weights' in defaultInputs()).toBe(false);
  });
});

describe('gear sources setting', () => {
  it('keeps M+ only from storage and drops unknown values', () => {
    expect(sanitizeInputs({ sources: 'noRaid' }).sources).toBe('noRaid');
    expect(sanitizeInputs({ sources: 'bogus' }).sources).toBe('all');
  });
});

describe('buff choices in saved inputs', () => {
  it('old saves get the default raid buffs and Auto oil; junk is dropped', async () => {
    const { sanitizeInputs, DEFAULT_RAID_BUFFS } = await import('../../src/ui/state');
    const old = sanitizeInputs({});
    expect(old.raidBuffs).toEqual(DEFAULT_RAID_BUFFS);
    expect(old.lockedOil).toBeNull();
    expect(sanitizeInputs({ raidBuffs: [410089, 'x', 1.5, 410089], lockedOil: 0 })).toMatchObject({ raidBuffs: [410089], lockedOil: 0 });
    expect(sanitizeInputs({ raidBuffs: [] }).raidBuffs).toEqual([]);
  });
});
