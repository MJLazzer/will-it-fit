import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { validateSeasonData } from '../../scripts/data/validate';

const load = (): any =>
  JSON.parse(readFileSync(new URL('../fixtures/season.min.json', import.meta.url), 'utf8'));

describe('validateSeasonData', () => {
  it('accepts the minimal valid fixture', () => {
    const r = validateSeasonData(load());
    if (!r.ok) throw new Error(r.errors.join('\n'));
    expect(r.ok).toBe(true);
    expect(r.data.items).toHaveLength(3);
  });

  it('rejects an item with an unknown slot and names the item id', () => {
    const d = load();
    d.items[1].slot = 'hat';
    const r = validateSeasonData(d);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.some((e) => e.includes('1002') && e.includes('slot'))).toBe(true);
  });

  it('rejects dr brackets not sorted by fromPct', () => {
    const d = load();
    d.dr = [d.dr[0], d.dr[2], d.dr[1]];
    const r = validateSeasonData(d);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.some((e) => e.includes('dr'))).toBe(true);
  });

  it('rejects catalyst offpieceSlots containing finger', () => {
    const d = load();
    d.catalyst.offpieceSlots = ['back', 'finger'];
    const r = validateSeasonData(d);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.some((e) => e.includes('catalyst') && e.includes('finger'))).toBe(true);
  });

  it('rejects non-objects without throwing', () => {
    expect(validateSeasonData(null).ok).toBe(false);
    expect(validateSeasonData('x').ok).toBe(false);
    expect(validateSeasonData({}).ok).toBe(false);
  });

  it('rejects a slotBudgetKey pointing at a missing budget column', () => {
    const d = load();
    d.scaling.slotBudgetKey.head = '9';
    expect(validateSeasonData(d).ok).toBe(false);
  });
});
