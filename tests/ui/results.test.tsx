// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, cleanup, fireEvent, within } from '@testing-library/react';
import { Results, devClass } from '../../src/ui/Results';
import { defaultInputs, type Inputs } from '../../src/ui/state';
import type { SolveResult, Pick, Candidate } from '../../src/solver/model';
import type { Position } from '../../src/core/types';
import { cand } from '../solver/fixtures';

const pick = (c: Candidate, o: Partial<Pick> = {}): Pick => ({ candidate: c, gems: [], addedSocket: false, enchant: null, ...o });

function result(o: Partial<SolveResult> = {}): SolveResult {
  const picks: Partial<Record<Position, Pick>> = {
    head: pick(cand('w:1', 'head', {}, { name: 'Helm of Tests', ilvl: 289, sourceLabel: 'Raid: Boss' })),
    chest: pick(cand('w:2~cat', 'chest', {}, { baseId: 'w:2', itemId: 2, name: 'Robe of Tests', catalyzed: true, isTier: true })),
    finger1: pick(cand('w:3', 'finger', {}, { name: 'Ring A' }), {
      gems: [{ id: 5, name: 'Deadly Gem', rating: {}, uniqueLimit: null }], addedSocket: true,
      enchant: { id: 6, name: 'Ring Enchant', slot: 'finger', rating: {} },
    }),
    main_hand: pick(cand('w:4:crit-haste', 'main_hand', {}, { name: 'Forged Sword', craftedStats: ['crit', 'haste'] })),
  };
  return {
    status: 'optimal', picks,
    flask: { id: 10, kind: 'flask', name: 'Flask A', rating: {}, pct: {} },
    food: { id: 11, kind: 'food', name: 'Food B', rating: {}, pct: {} },
    percents: { noBuffs: { crit: 29.8, haste: 20, mastery: 40, vers: 5 }, withBuffs: { crit: 30.2, haste: 21.5, mastery: 45, vers: 8 } },
    deviation: { crit: 0.2, haste: -1.5, mastery: 5 },
    catalystUsed: 1, avgIlvl: 290, ...o,
  };
}
const inp = (o: Partial<Inputs> = {}): Inputs => ({ ...defaultInputs(), targets: { crit: 30, haste: 23, mastery: 40 }, ...o });

afterEach(cleanup);

describe('Results', () => {
  it('renders one row per picked position', () => {
    render(<Results result={result()} inputs={inp()} lang="en" onChange={vi.fn()} ignored={[]} equippedAvgIlvl={null} />);
    expect(screen.getByText('Helm of Tests')).toBeTruthy();
    expect(screen.getByText('Robe of Tests')).toBeTruthy();
    expect(screen.getByText('Raid: Boss')).toBeTruthy();
    expect(screen.getByText('289')).toBeTruthy();
    expect(screen.getAllByTestId('pick-row')).toHaveLength(4);
    expect(screen.getByText(/Deadly Gem/)).toBeTruthy();
    expect(screen.getByText(/added socket/)).toBeTruthy();
    expect(screen.getByText('Ring Enchant')).toBeTruthy();
    expect(screen.getByText(/Craft with Crit \/ Haste/)).toBeTruthy();
    expect(screen.getByText(/Catalyst charges used: 1/)).toBeTruthy();
  });
  it('shows the Catalyst badge only for catalysed picks', () => {
    render(<Results result={result()} inputs={inp()} lang="en" onChange={vi.fn()} ignored={[]} equippedAvgIlvl={null} />);
    const badges = screen.getAllByText('→ Catalyst');
    expect(badges).toHaveLength(1);
    expect(badges[0].closest('[data-testid="pick-row"]')!.textContent).toContain('Robe of Tests');
  });
  it('colours deviations', () => {
    expect(devClass(0.5)).toBe('dev-good');
    expect(devClass(-0.3)).toBe('dev-good');
    expect(devClass(-1.5)).toBe('dev-warn');
    expect(devClass(2)).toBe('dev-warn');
    expect(devClass(2.01)).toBe('dev-bad');
    render(<Results result={result()} inputs={inp()} lang="en" onChange={vi.fn()} ignored={[]} equippedAvgIlvl={null} />);
    expect(screen.getByText('+0.20').className).toContain('dev-good');
    expect(screen.getByText('−1.50').className).toContain('dev-warn');
    expect(screen.getByText('+5.00').className).toContain('dev-bad');
    expect(screen.getByText('30.20%')).toBeTruthy();
    expect(screen.getByText('29.80%')).toBeTruthy();
  });
  it('shows chosen flask and food in the with-buffs column only', () => {
    render(<Results result={result()} inputs={inp()} lang="en" onChange={vi.fn()} ignored={[]} equippedAvgIlvl={null} />);
    expect(screen.getByText(/Flask A/)).toBeTruthy();
    expect(screen.getByText(/Food B/)).toBeTruthy();
    cleanup();
    render(<Results result={result({ flask: null, food: null })} inputs={inp({ column: 'noBuffs' })} lang="en" onChange={vi.fn()} ignored={[]} equippedAvgIlvl={null} />);
    expect(screen.queryByText(/Flask A/)).toBeNull();
  });
  it('weaker-than-current banner when avgIlvl is below the equipped average', () => {
    render(<Results result={result()} inputs={inp()} lang="en" onChange={vi.fn()} ignored={[]} equippedAvgIlvl={295} />);
    expect(screen.getByText(/weaker than your current gear/)).toBeTruthy();
    cleanup();
    render(<Results result={result()} inputs={inp()} lang="en" onChange={vi.fn()} ignored={[]} equippedAvgIlvl={285} />);
    expect(screen.queryByText(/weaker than your current gear/)).toBeNull();
    cleanup();
    render(<Results result={result()} inputs={inp()} lang="en" onChange={vi.fn()} ignored={[]} equippedAvgIlvl={null} />);
    expect(screen.queryByText(/weaker than your current gear/)).toBeNull();
  });
  it('time-limit and infeasible banners', () => {
    render(<Results result={result({ status: 'time_limit' })} inputs={inp()} lang="en" onChange={vi.fn()} ignored={[]} equippedAvgIlvl={null} />);
    expect(screen.getByText(/may not be optimal/)).toBeTruthy();
    cleanup();
    render(<Results result={result({ status: 'time_limit', picks: {} })} inputs={inp()} lang="en" onChange={vi.fn()} ignored={[]} equippedAvgIlvl={null} />);
    expect(screen.getByText(/No set found in time/)).toBeTruthy();
    expect(screen.queryAllByTestId('pick-row')).toHaveLength(0);
    cleanup();
    render(<Results result={result({ status: 'infeasible', picks: {} })} inputs={inp()} lang="en" onChange={vi.fn()} ignored={[]} equippedAvgIlvl={null} />);
    expect(screen.getByText(/No valid set/)).toBeTruthy();
  });
  it('lists ignored items with a reason', () => {
    render(<Results result={result()} inputs={inp({ mode: 'bag' })} lang="en" onChange={vi.fn()} equippedAvgIlvl={null}
      ignored={[{ name: 'Old Boots', itemId: 1, reason: 'unknown_item' }, { name: 'gem 7', itemId: 7, reason: 'unknown_gem' }]} />);
    const list = screen.getByRole('list', { name: /Ignored items/ });
    expect(within(list).getByText(/Old Boots/).textContent).toMatch(/not in this season/);
    expect(within(list).getByText(/gem 7/).textContent).toMatch(/unknown gem/i);
  });
  it('lock button writes the position into inputs.locked; unlock removes it', () => {
    const onChange = vi.fn();
    const inputs = inp({ locked: { main_hand: 'w:4:crit-haste' } });
    render(<Results result={result()} inputs={inputs} lang="en" onChange={onChange} ignored={[]} equippedAvgIlvl={null} />);
    fireEvent.click(screen.getByRole('button', { name: 'Lock Chest' }));
    expect(onChange).toHaveBeenLastCalledWith({ ...inputs, locked: { main_hand: 'w:4:crit-haste', chest: 'w:2~cat' } });
    fireEvent.click(screen.getByRole('button', { name: 'Unlock Main hand' }));
    expect(onChange).toHaveBeenLastCalledWith({ ...inputs, locked: {} });
  });
  it('localises generic source labels, keeps instance names', () => {
    const r = result();
    r.picks.head = pick(cand('w:9', 'head', {}, { name: 'Crafted Helm', sourceLabel: 'Crafting' }));
    r.picks.chest = pick(cand('w:8', 'chest', {}, { name: 'Delve Chest', sourceLabel: 'Delves' }));
    r.picks.finger1 = pick(cand('w:7', 'finger', {}, { name: 'Vault Ring', sourceLabel: 'Great Vault (M+ / Delves)' }));
    r.picks.main_hand = pick(cand('w:6', 'main_hand', {}, { name: 'Raid Sword', sourceLabel: 'The Venomous Abyss: Boss' }));
    render(<Results result={r} inputs={inp()} lang="uk" onChange={vi.fn()} ignored={[]} equippedAvgIlvl={null} />);
    expect(screen.getByText('Крафт')).toBeTruthy();
    expect(screen.getByText('Підземелля')).toBeTruthy();
    expect(screen.getByText('Великий сейф (М+ / підземелля)')).toBeTruthy();
    expect(screen.getByText('The Venomous Abyss: Boss')).toBeTruthy();
  });
  it('Ukrainian', () => {
    render(<Results result={result()} inputs={inp()} lang="uk" onChange={vi.fn()} ignored={[]} equippedAvgIlvl={null} />);
    expect(screen.getByText('→ Каталізатор')).toBeTruthy();
  });
});
