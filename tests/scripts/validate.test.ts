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

  it('race classIds: optional, but when given a non-empty list of class ids', () => {
    const d = load();
    d.races[0].classIds = [1, 13];
    expect(validateSeasonData(d).ok).toBe(true);
    d.races[0].classIds = [];
    const r = validateSeasonData(d);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.some((e) => e.includes('classIds'))).toBe(true);
  });

  it('rejects an item without icon', () => {
    const d = load();
    delete d.items[0].icon;
    const r = validateSeasonData(d);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.some((e) => e.includes('icon'))).toBe(true);
  });

  it('rejects a non-integer quality', () => {
    const d = load();
    d.items[0].quality = 'epic';
    const r = validateSeasonData(d);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.some((e) => e.includes('quality'))).toBe(true);
  });

  it('accepts an empty icon', () => {
    const d = load();
    d.items[0].icon = '';
    const r = validateSeasonData(d);
    if (!r.ok) expect(r.errors.filter((e) => e.includes('icon'))).toEqual([]);
  });

  it('accepts randomAlloc as two positive integers and rejects anything else', () => {
    const d = load();
    d.items[0].randomAlloc = [4662, 2338];
    expect(validateSeasonData(d).ok).toBe(false); // random-stat items are export-only: no sources
    d.items[0].sources = [];
    expect(validateSeasonData(d).ok).toBe(true);
    for (const bad of [[4662], [1, -2], 'x', [1.5, 2]]) {
      d.items[0].randomAlloc = bad;
      const r = validateSeasonData(d);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.errors.some((e) => e.includes('randomAlloc'))).toBe(true);
    }
  });

  it('rejects missing craftedStatBonuses or a non-stat entry', () => {
    const d = load();
    d.craftedStatBonuses.x = ['crit'];
    d.craftedStatBonuses[8791] = ['speed'];
    const r = validateSeasonData(d);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.filter((e) => e.includes('craftedStatBonuses'))).toHaveLength(2);
    delete d.craftedStatBonuses;
    const r2 = validateSeasonData(d);
    expect(r2.ok).toBe(false);
  });

  it('rejects a bad statTalents choiceIndex or tier', () => {
    const d = load();
    d.specs[0].statTalents = [{ nodeId: 1, perRankPct: {}, choiceIndex: 4 }, { nodeId: 2, perRankPct: {}, tier: { offset: -1, max: 2 } }];
    const r = validateSeasonData(d);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.filter((e) => /choiceIndex|tier/.test(e))).toHaveLength(2);
    d.specs[0].statTalents = [{ nodeId: 1, perRankPct: {}, choiceIndex: 1 }, { nodeId: 2, perRankPct: {}, tier: { offset: 1, max: 2 } }];
    expect(validateSeasonData(d).ok).toBe(true);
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

  it('rejects a missing or non-positive catalystCurrencyId', () => {
    for (const v of [undefined, 0, -1, 1.5, '3465']) {
      const d = load();
      d.catalystCurrencyId = v;
      const r = validateSeasonData(d);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.errors.some((e) => e.includes('catalystCurrencyId'))).toBe(true);
    }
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

  it('rejects an item without specIds or with a non-integer spec id', () => {
    const d = load();
    delete d.items[0].specIds;
    d.items[2].specIds = [71, 'x'];
    const r = validateSeasonData(d);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.errors.some((e) => e.includes('1001') && e.includes('specIds'))).toBe(true);
      expect(r.errors.some((e) => e.includes('1003') && e.includes('specIds'))).toBe(true);
    }
  });

  it('rejects mainHandOnly that is not boolean or set on a non-main-hand item', () => {
    const d = load();
    d.items[0].mainHandOnly = 'yes';
    d.items[1].mainHandOnly = true;
    const r = validateSeasonData(d);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.errors.some((e) => e.includes('1001') && e.includes('mainHandOnly'))).toBe(true);
      expect(r.errors.some((e) => e.includes('1002') && e.includes('mainHandOnly'))).toBe(true);
    }
  });

  it('rejects a race without ratingMult or with a bad value', () => {
    const d = load();
    d.races[0].ratingMult = { crit: '0.02' };
    const r = validateSeasonData(d);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.some((e) => e.includes('human') && e.includes('ratingMult'))).toBe(true);
    delete d.races[0].ratingMult;
    expect(validateSeasonData(d).ok).toBe(false);
  });

  it.each(['items', 'tracks', 'specs', 'races', 'buffs', 'gems', 'enchants'])('rejects empty %s', (key) => {
    const d = load();
    d[key] = [];
    const r = validateSeasonData(d);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.some((e) => e.includes(key) && e.includes('empty'))).toBe(true);
  });
});
