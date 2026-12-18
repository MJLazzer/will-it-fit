// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { render, screen, cleanup } from '@testing-library/react';
import { GearCompare } from '../../src/ui/GearCompare';
import type { SimcItem, SimcProfile } from '../../src/core/simc';
import type { Position, SeasonData, Slot } from '../../src/core/types';
import type { Candidate, SolveResult } from '../../src/solver/model';
import { cand } from '../solver/fixtures';

const data = JSON.parse(readFileSync('tests/fixtures/season.min.json', 'utf8')) as SeasonData;
const worn = (position: Position, itemId: number, ilvl: number): SimcItem =>
  ({ position, slot: position.replace(/\d$/, '') as Slot, itemId, ilvl, name: '', bonusIds: [], gemIds: [], enchantId: null });
const profile = (equipped: SimcItem[]): SimcProfile =>
  ({ className: 'warrior', specName: 'fury', race: 'human', level: 90, talents: null, equipped, bags: [], warnings: [], catalystCurrencies: {} });
const result = (picks: Partial<Record<Position, Candidate>>): SolveResult => ({
  status: 'optimal', flask: null, food: null, deviation: {}, catalystUsed: 0, avgIlvl: 289,
  picks: Object.fromEntries(Object.entries(picks).map(([p, c]) => [p, { candidate: c!, gems: [], addedSocket: false, enchant: null }])),
  percents: { noBuffs: { crit: 0, haste: 0, mastery: 0, vers: 0 }, withBuffs: { crit: 0, haste: 0, mastery: 0, vers: 0 } },
});
const picks = {
  head: cand('w:1001', 'head', {}, { itemId: 1001, name: 'Test Helm', ilvl: 289 }),
  finger1: cand('w:1002', 'finger', {}, { itemId: 1002, name: 'Test Ring', ilvl: 289 }),
  main_hand: cand('w:1003:crit-haste', 'main_hand', {}, { itemId: 1003, name: 'Test Sword', ilvl: 289, craftedStats: ['crit', 'haste'] }),
};
const me = profile([worn('head', 1001, 276), worn('finger1', 1002, 289), worn('main_hand', 4242, 289)]);

afterEach(cleanup);

describe('GearCompare', () => {
  it('two dolls with a profile, target only without', () => {
    const { container, rerender } = render(<GearCompare profile={me} result={result(picks)} data={data} mode="wishlist" lang="en" equippedAvg={280} />);
    expect(container.querySelectorAll('.doll')).toHaveLength(2);
    expect(screen.getByText('Now on you')).toBeTruthy();
    expect(screen.getByText('Target')).toBeTruthy();
    rerender(<GearCompare profile={null} result={result(picks)} data={data} mode="wishlist" lang="en" equippedAvg={null} />);
    expect(container.querySelectorAll('.doll')).toHaveLength(1);
    expect(screen.getByText('Paste a SimC export to compare with what you wear')).toBeTruthy();
  });
  it('changed slots carry their status mark', () => {
    const { container } = render(<GearCompare profile={me} result={result(picks)} data={data} mode="wishlist" lang="en" equippedAvg={280} />);
    const target = container.querySelectorAll('.doll')[1];
    const cell = (pos: string) => target.querySelector(`[data-pos="${pos}"]`)!;
    expect(cell('head').classList.contains('upg')).toBe(true);
    expect(cell('main_hand').classList.contains('rep')).toBe(true);
    expect(cell('finger1').classList.contains('rep') || cell('finger1').classList.contains('upg')).toBe(false);
  });
  it('cell aria-label names both items and the status', () => {
    render(<GearCompare profile={me} result={result(picks)} data={data} mode="wishlist" lang="en" equippedAvg={280} />);
    expect(screen.getByLabelText('Head: Test Helm 276 → Test Helm 289, Upgrade')).toBeTruthy();
    expect(screen.getByLabelText('Ring 1: Test Ring 289 → Test Ring 289, Keep')).toBeTruthy();
  });
  it('Ukrainian labels', () => {
    render(<GearCompare profile={me} result={result(picks)} data={data} mode="wishlist" lang="uk" equippedAvg={280} />);
    expect(screen.getByText('Зараз на тобі')).toBeTruthy();
    expect(screen.getByText('Ціль')).toBeTruthy();
  });
});
