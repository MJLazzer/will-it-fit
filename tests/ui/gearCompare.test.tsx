// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import { wornItemInfo } from '../../src/core/candidates';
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

describe('GearCompare: item tooltip', () => {
  const helm = cand('w:1001', 'head', { crit: 500, haste: 0, mastery: 0, vers: 0 }, { itemId: 1001, name: 'Test Helm', ilvl: 289, sourceLabel: 'Raid: Boss' });
  const res = () => result({ head: helm });
  const cell = () => document.querySelectorAll('.doll')[document.querySelectorAll('.doll').length - 1].querySelector('[data-pos="head"]') as HTMLElement;

  it('hover shows name, ilvl and ratings', () => {
    render(<GearCompare profile={null} result={res()} data={data} mode="wishlist" lang="en" equippedAvg={null} />);
    fireEvent.pointerEnter(cell(), { pointerType: 'mouse' });
    const tip = screen.getByRole('tooltip').textContent!;
    expect(tip).toContain('Test Helm');
    expect(tip).toContain('Item Level 289');
    expect(tip).toContain('+500 Critical Strike');
    expect(tip).toContain('Raid: Boss');
    expect(tip).not.toContain('Haste');
    fireEvent.pointerLeave(cell(), { pointerType: 'mouse' });
    expect(screen.queryByRole('tooltip')).toBeNull();
  });
  it('target tooltip compares with the worn item', () => {
    const worn280 = profile([worn('head', 1001, 280)]);
    const before = wornItemInfo(worn280.equipped[0], data).rating!;
    render(<GearCompare profile={worn280} result={res()} data={data} mode="wishlist" lang="en" equippedAvg={280} />);
    fireEvent.pointerEnter(cell(), { pointerType: 'mouse' });
    const tip = screen.getByRole('tooltip');
    expect(tip.textContent).toContain('Now on you');
    const diffs = [...tip.querySelectorAll('.tip-diff li')].map((li) => [li.className, li.textContent]);
    const exp: [string, string][] = [];
    for (const [s, name] of [['crit', 'Critical Strike'], ['haste', 'Haste'], ['mastery', 'Mastery'], ['vers', 'Versatility']] as const) {
      const d = (s === 'crit' ? 500 : 0) - before[s];
      if (d !== 0) exp.push([d > 0 ? 'up' : 'down', `${d > 0 ? '+' : '−'}${Math.abs(d)} ${name}`]);
    }
    expect(exp.length).toBeGreaterThan(0);
    expect(diffs).toEqual(exp);
  });
  it('focus opens, Escape closes', () => {
    render(<GearCompare profile={null} result={res()} data={data} mode="wishlist" lang="en" equippedAvg={null} />);
    fireEvent.focus(cell());
    expect(screen.getByRole('tooltip')).toBeTruthy();
    expect(cell().getAttribute('aria-describedby')).toBe(screen.getByRole('tooltip').id);
    fireEvent.keyDown(cell(), { key: 'Escape' });
    expect(screen.queryByRole('tooltip')).toBeNull();
  });
  it('tap toggles the tooltip', () => {
    render(<GearCompare profile={null} result={res()} data={data} mode="wishlist" lang="en" equippedAvg={null} />);
    fireEvent.pointerEnter(cell(), { pointerType: 'touch' });
    expect(screen.queryByRole('tooltip')).toBeNull();
    fireEvent.click(cell());
    expect(screen.getByRole('tooltip')).toBeTruthy();
    fireEvent.click(cell());
    expect(screen.queryByRole('tooltip')).toBeNull();
  });
  it('no compare block without a profile', () => {
    render(<GearCompare profile={null} result={res()} data={data} mode="wishlist" lang="en" equippedAvg={null} />);
    fireEvent.pointerEnter(cell(), { pointerType: 'mouse' });
    expect(screen.getByRole('tooltip').querySelector('.tip-diff')).toBeNull();
    expect(screen.getByRole('tooltip').textContent).not.toContain('Now on you');
  });
  it('Ukrainian long stat names', () => {
    render(<GearCompare profile={null} result={res()} data={data} mode="wishlist" lang="uk" equippedAvg={null} />);
    fireEvent.pointerEnter(cell(), { pointerType: 'mouse' });
    expect(screen.getByRole('tooltip').textContent).toContain('+500 Критичний удар');
    expect(screen.getByRole('tooltip').textContent).toContain('Рівень предмета 289');
  });
  it('a worn catalysed piece says Catalysed, not the catalyst action', () => {
    const p = profile([{ ...worn('head', 1001, 280), statsFrom: 1001 }]);
    render(<GearCompare profile={p} result={res()} data={data} mode="wishlist" lang="en" equippedAvg={280} />);
    fireEvent.pointerEnter(cell(), { pointerType: 'mouse' });
    const now = screen.getByRole('tooltip').querySelector('.tip-compare')!.textContent!;
    expect(now).toContain('Catalysed');
    expect(now).not.toContain('→ Catalyst');
  });
  it('a real tap (pointerdown, focus, click) opens the tooltip', () => {
    render(<GearCompare profile={null} result={res()} data={data} mode="wishlist" lang="en" equippedAvg={null} />);
    fireEvent.pointerDown(cell(), { pointerType: 'touch' });
    fireEvent.focus(cell());
    fireEvent.click(cell());
    expect(screen.getByRole('tooltip')).toBeTruthy();
  });
  it('a mouse click on a hovered cell keeps the tooltip open', () => {
    render(<GearCompare profile={null} result={res()} data={data} mode="wishlist" lang="en" equippedAvg={null} />);
    fireEvent.pointerEnter(cell(), { pointerType: 'mouse' });
    fireEvent.pointerDown(cell(), { pointerType: 'mouse' });
    fireEvent.focus(cell());
    fireEvent.click(cell());
    expect(screen.getByRole('tooltip')).toBeTruthy();
  });
  it('tapping elsewhere closes an open tooltip', () => {
    render(<GearCompare profile={null} result={res()} data={data} mode="wishlist" lang="en" equippedAvg={null} />);
    fireEvent.pointerDown(cell(), { pointerType: 'touch' });
    fireEvent.click(cell());
    expect(screen.getByRole('tooltip')).toBeTruthy();
    fireEvent.pointerDown(document.body, { pointerType: 'touch' });
    expect(screen.queryByRole('tooltip')).toBeNull();
  });
});

describe('GearCompare: crafted items', () => {
  it('marks a crafted pick in the target doll and says so in its label', () => {
    const crafted = { ...picks, head: cand('w:1001', 'head', {}, { itemId: 1001, name: 'Test Helm', ilvl: 331, sourceKind: 'crafted' }) };
    const { container } = render(<GearCompare profile={null} result={result(crafted)} data={data} mode="wishlist" lang="en" equippedAvg={null} />);
    const head = container.querySelector('button[data-pos="head"]')!;
    expect(head.querySelector('.craft-mark')).toBeTruthy();
    expect(head.getAttribute('aria-label')).toMatch(/crafted/i);
    expect(container.querySelector('button[data-pos="finger1"] .craft-mark')).toBeNull();
  });
});
