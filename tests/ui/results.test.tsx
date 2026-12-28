// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { render, screen, cleanup, fireEvent, within } from '@testing-library/react';
import { Results, devClass, missedStats, trinketRankingUrl } from '../../src/ui/Results';
import { defaultInputs, tryDecodeInputs, type Inputs } from '../../src/ui/state';
import type { SolveResult, Pick, Candidate } from '../../src/solver/model';
import type { Position, SeasonData } from '../../src/core/types';
import { cand } from '../solver/fixtures';
import { qualityText } from '../../src/ui/theme';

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
  it('each pick row shows an icon', () => {
    const { container } = render(<Results result={result()} inputs={inp()} locked={{}} lang="en" onChange={vi.fn()} ignored={[]} equippedAvgIlvl={null} />);
    expect(container.querySelectorAll('[data-testid="pick-row"] .item-icon')).toHaveLength(4);
  });

  it('item name uses the quality text colour', () => {
    render(<Results result={result()} inputs={inp()} locked={{}} lang="en" onChange={vi.fn()} ignored={[]} equippedAvgIlvl={null} />);
    const probe = document.createElement('span');
    probe.style.color = qualityText(4);
    expect(screen.getByText('Helm of Tests').style.color).toBe(probe.style.color);
  });

  it('renders one row per picked position', () => {
    render(<Results result={result()} inputs={inp()} locked={{}} lang="en" onChange={vi.fn()} ignored={[]} equippedAvgIlvl={null} />);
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
    render(<Results result={result()} inputs={inp()} locked={{}} lang="en" onChange={vi.fn()} ignored={[]} equippedAvgIlvl={null} />);
    const badges = screen.getAllByText('→ Catalyst');
    expect(badges).toHaveLength(1);
    expect(badges[0].closest('[data-testid="pick-row"]')!.textContent).toContain('Robe of Tests');
  });
  it('colours deviations: a hit is green, over the target yellow, under it red', () => {
    expect(devClass(0.1)).toBe('dev-good');
    expect(devClass(-0.1)).toBe('dev-good');
    expect(devClass(0.13)).toBe('dev-over');
    expect(devClass(5)).toBe('dev-over');
    expect(devClass(-0.3)).toBe('dev-bad');
    // Mistweaver mastery: 0.1 point = 3.12 %.
    expect(devClass(3, 31.185)).toBe('dev-good');
    expect(devClass(-4, 31.185)).toBe('dev-bad');
    const { container } = render(<Results result={result({ deviation: { crit: 0.05, haste: -1.5, mastery: 0.13 } })} inputs={inp()} locked={{}} lang="en" onChange={vi.fn()} ignored={[]} equippedAvgIlvl={null} />);
    const table = within(container.querySelector('table.stats') as HTMLElement);
    const cell = (re: RegExp) => table.getByText(re).closest('span')!;
    expect(cell(/^\+0\.05$/).className).toContain('dev-good');
    expect(cell(/\+0\.13 over/).className).toContain('dev-over');
    expect(cell(/−1\.50 under/).className).toContain('dev-bad');
    cleanup();
    render(<Results result={result()} inputs={inp()} locked={{}} lang="en" onChange={vi.fn()} ignored={[]} equippedAvgIlvl={null} />);
    const stats = within(document.querySelector('table.stats') as HTMLElement);
    expect(stats.getByText('30.20%')).toBeTruthy();
    expect(stats.getByText('29.80%')).toBeTruthy();
  });
  it('a stat with no target shows a dash for target and deviation, a typed 0 shows 0.00%', () => {
    render(<Results result={result({ deviation: { crit: 0.2, haste: -1.5, mastery: 5 } })} inputs={inp()} locked={{}} lang="en" onChange={vi.fn()} ignored={[]} equippedAvgIlvl={null} />);
    const versRow = () => screen.getByRole('rowheader', { name: 'Versatility' }).closest('tr')!;
    const cells = () => [...versRow().querySelectorAll('td')].map((td) => td.textContent);
    expect(cells()[0]).toBe('—');
    expect(cells()[3]).toBe('—');
    cleanup();
    render(<Results result={result({ deviation: { crit: 0.2, vers: 5 } })} inputs={inp({ targets: { crit: 30, vers: 0 } })} locked={{}} lang="en" onChange={vi.fn()} ignored={[]} equippedAvgIlvl={null} />);
    expect(cells()[0]).toBe('0.00%');
  });
  it('names the weapon meta source under the picks, only when the spec has one', () => {
    const spec = { id: 72, weaponMeta: { source: 'mythicstats', date: '2026-12-18', mainHand: {}, offHand: {} } };
    const withMeta = { specs: [spec] } as unknown as SeasonData;
    render(<Results result={result()} inputs={inp({ specId: 72 })} locked={{}} lang="en" onChange={vi.fn()} ignored={[]} equippedAvgIlvl={null} data={withMeta} />);
    expect(screen.getByText('Weapons follow what top M+ players wear (mythicstats.com, 2026-12-18).')).toBeTruthy();
    cleanup();
    render(<Results result={result()} inputs={inp({ specId: 72 })} locked={{}} lang="uk" onChange={vi.fn()} ignored={[]} equippedAvgIlvl={null}
      data={{ specs: [{ ...spec, weaponMeta: { ...spec.weaponMeta, source: 'murlok' } }] } as unknown as SeasonData} />);
    expect(screen.getByText('Зброя — як у топ-гравців M+ (murlok.io, 2026-12-18).')).toBeTruthy();
    cleanup();
    render(<Results result={result()} inputs={inp({ specId: 72 })} locked={{}} lang="en" onChange={vi.fn()} ignored={[]} equippedAvgIlvl={null}
      data={{ specs: [{ id: 72 }] } as unknown as SeasonData} />);
    expect(screen.queryByText(/Weapons follow/)).toBeNull();
  });
  it('shows chosen flask and food in the with-buffs column only', () => {
    render(<Results result={result()} inputs={inp({ column: 'withBuffs' })} locked={{}} lang="en" onChange={vi.fn()} ignored={[]} equippedAvgIlvl={null} />);
    expect(screen.getByText(/Flask A/)).toBeTruthy();
    expect(screen.getByText(/Food B/)).toBeTruthy();
    cleanup();
    render(<Results result={result({ flask: null, food: null })} inputs={inp({ column: 'noBuffs' })} locked={{}} lang="en" onChange={vi.fn()} ignored={[]} equippedAvgIlvl={null} />);
    expect(screen.queryByText(/Flask A/)).toBeNull();
  });
  it('weaker-than-current banner when avgIlvl is below the equipped average', () => {
    render(<Results result={result()} inputs={inp()} locked={{}} lang="en" onChange={vi.fn()} ignored={[]} equippedAvgIlvl={295} />);
    expect(screen.getByText(/weaker than your current gear/)).toBeTruthy();
    cleanup();
    render(<Results result={result()} inputs={inp()} locked={{}} lang="en" onChange={vi.fn()} ignored={[]} equippedAvgIlvl={285} />);
    expect(screen.queryByText(/weaker than your current gear/)).toBeNull();
    cleanup();
    render(<Results result={result()} inputs={inp()} locked={{}} lang="en" onChange={vi.fn()} ignored={[]} equippedAvgIlvl={null} />);
    expect(screen.queryByText(/weaker than your current gear/)).toBeNull();
  });
  it('time-limit and infeasible banners', () => {
    render(<Results result={result({ status: 'time_limit' })} inputs={inp()} locked={{}} lang="en" onChange={vi.fn()} ignored={[]} equippedAvgIlvl={null} />);
    expect(screen.getByText(/may not be optimal/)).toBeTruthy();
    cleanup();
    render(<Results result={result({ status: 'time_limit', picks: {} })} inputs={inp()} locked={{}} lang="en" onChange={vi.fn()} ignored={[]} equippedAvgIlvl={null} />);
    expect(screen.getByText(/No set found in time/)).toBeTruthy();
    expect(screen.queryAllByTestId('pick-row')).toHaveLength(0);
    cleanup();
    render(<Results result={result({ status: 'infeasible', picks: {} })} inputs={inp()} locked={{}} lang="en" onChange={vi.fn()} ignored={[]} equippedAvgIlvl={null} />);
    expect(screen.getByText(/No valid set/)).toBeTruthy();
  });
  it('lists ignored items with a reason', () => {
    render(<Results result={result()} inputs={inp({ mode: 'bag' })} locked={{}} lang="en" onChange={vi.fn()} equippedAvgIlvl={null}
      ignored={[{ name: 'Old Boots', itemId: 1, reason: 'unknown_item' }, { name: 'gem 7', itemId: 7, reason: 'unknown_gem' }]} />);
    const list = screen.getByRole('list', { name: /Ignored items/ });
    expect(within(list).queryByText(/Old Boots/)).toBeNull();
    expect(screen.getByTestId('old-gear').textContent).toMatch(/past seasons are not counted \(1\): Old Boots/);
    expect(within(list).getByText(/gem 7/).textContent).toMatch(/unknown gem/i);
  });
  it('lock button patches the current locks (not the result snapshot); unlock removes it', () => {
    const onChange = vi.fn();
    // The snapshot (inputs) has other locks than the page now: the buttons follow `locked`, and patch only locks.
    const inputs = inp({ locked: { head: 'w:1' } });
    render(<Results result={result()} inputs={inputs} locked={{ main_hand: 'w:4:crit-haste' }} lang="en" onChange={onChange} ignored={[]} equippedAvgIlvl={null} />);
    expect(screen.getByRole('button', { name: 'Lock Head' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Lock Chest' }));
    expect(onChange).toHaveBeenLastCalledWith({ locked: { main_hand: 'w:4:crit-haste', chest: 'w:2~cat' } });
    fireEvent.click(screen.getByRole('button', { name: 'Unlock Main hand' }));
    expect(onChange).toHaveBeenLastCalledWith({ locked: {} });
  });
  it('row is locked by a matching item lock (pooled ring positions)', () => {
    render(<Results result={result()} inputs={inp()} locked={{ finger2: 'w:3*', main_hand: 'w:4*' }} lang="en" onChange={vi.fn()} ignored={[]} equippedAvgIlvl={null} />);
    const ring = screen.getByRole('button', { name: 'Unlock Ring 1' });
    expect(ring.getAttribute('aria-pressed')).toBe('true');
    expect(ring.closest('tr')!.className).toBe('locked');
    expect(screen.getByRole('button', { name: 'Unlock Main hand' })).toBeTruthy();
  });
  it('unlocking an item-locked row removes the item lock', () => {
    const onChange = vi.fn();
    render(<Results result={result()} inputs={inp()} locked={{ finger2: 'w:3*', head: 'w:1' }} lang="en" onChange={onChange} ignored={[]} equippedAvgIlvl={null} />);
    fireEvent.click(screen.getByRole('button', { name: 'Unlock Ring 1' }));
    expect(onChange).toHaveBeenLastCalledWith({ locked: { head: 'w:1' } });
  });
  it('localises generic source labels, keeps instance names', () => {
    const r = result();
    r.picks.head = pick(cand('w:9', 'head', {}, { name: 'Crafted Helm', sourceLabel: 'Some Crafting Name', sourceKind: 'crafted' }));
    r.picks.chest = pick(cand('w:8', 'chest', {}, { name: 'Delve Chest', sourceLabel: 'Delves', sourceKind: 'delve' }));
    r.picks.finger1 = pick(cand('w:7', 'finger', {}, { name: 'Vault Ring', sourceLabel: 'x', sourceKind: 'vault' }));
    r.picks.finger2 = pick(cand('b:1', 'finger', {}, { name: 'Bag Ring', sourceLabel: 'y', sourceKind: 'bag' }));
    r.picks.main_hand = pick(cand('w:6', 'main_hand', {}, { name: 'Raid Sword', sourceLabel: 'The Venomous Abyss: Boss' }));
    render(<Results result={r} inputs={inp()} locked={{}} lang="uk" onChange={vi.fn()} ignored={[]} equippedAvgIlvl={null} />);
    expect(screen.getByText('Крафт')).toBeTruthy();
    expect(screen.getByText('Делви')).toBeTruthy();
    expect(screen.getByText('Великий сейф')).toBeTruthy();
    expect(screen.getByText('Сумки')).toBeTruthy();
    expect(screen.getByText('The Venomous Abyss: Boss')).toBeTruthy();
  });
  it('Ukrainian', () => {
    render(<Results result={result()} inputs={inp()} locked={{}} lang="uk" onChange={vi.fn()} ignored={[]} equippedAvgIlvl={null} />);
    expect(screen.getByText('→ Каталізатор')).toBeTruthy();
  });
});

describe('miss hint', () => {
  it('missedStats lists targeted stats missed by more than 0.5', () => {
    expect(missedStats(result({ deviation: { crit: 0.2, haste: -1.5, mastery: 5 } }))).toEqual([{ stat: 'haste', dev: -1.5 }, { stat: 'mastery', dev: 5 }]);
  });
  it('only targeted stats are listed', () => {
    // vers has no target, so no deviation, even though its percent is far from anything.
    expect(missedStats(result({ deviation: { crit: -0.6 } }))).toEqual([{ stat: 'crit', dev: -0.6 }]);
  });
  it('hint names the missed stat and suggests changing the target or locking an item', () => {
    render(<Results result={result()} inputs={inp()} locked={{}} lang="en" onChange={vi.fn()} ignored={[]} equippedAvgIlvl={null} />);
    const hint = screen.getByTestId('miss-hint').textContent!;
    expect(hint).toContain('Haste −1.50%');
    expect(hint).toContain('Mastery +5.00%');
    expect(hint).not.toContain('Crit');
    expect(hint).not.toMatch(/importance/);
    expect(hint).toMatch(/lock/);
  });
  it('no hint when every target is within 0.5', () => {
    render(<Results result={result({ deviation: { crit: 0.2, haste: -0.5 } })} inputs={inp()} locked={{}} lang="en" onChange={vi.fn()} ignored={[]} equippedAvgIlvl={null} />);
    expect(screen.queryByTestId('miss-hint')).toBeNull();
  });
  it('Ukrainian hint', () => {
    render(<Results result={result()} inputs={inp()} locked={{}} lang="uk" onChange={vi.fn()} ignored={[]} equippedAvgIlvl={null} />);
    expect(screen.getByTestId('miss-hint').textContent).toMatch(/закріпіть потрібну річ/);
  });
});

describe('Results: crafted badge', () => {
  it('a crafted pick shows its source as a Crafting badge, others do not', () => {
    const r = result();
    r.picks.head = pick(cand('w:9', 'head', {}, { name: 'Crafted Helm', sourceLabel: 'Crafting', sourceKind: 'crafted' }));
    render(<Results result={r} inputs={inp()} locked={{}} lang="en" onChange={vi.fn()} ignored={[]} equippedAvgIlvl={null} />);
    const badges = [...document.querySelectorAll('.badge.craft')];
    expect(badges).toHaveLength(1);
    expect(badges[0].textContent).toBe('Crafting');
    expect(badges[0].closest('tr')!.textContent).toMatch(/Crafted Helm/);
  });
  it('Ukrainian badge', () => {
    const r = result();
    r.picks.head = pick(cand('w:9', 'head', {}, { name: 'Crafted Helm', sourceLabel: 'Crafting', sourceKind: 'crafted' }));
    render(<Results result={r} inputs={inp()} locked={{}} lang="uk" onChange={vi.fn()} ignored={[]} equippedAvgIlvl={null} />);
    expect(document.querySelector('.badge.craft')!.textContent).toBe('Крафт');
  });
});

describe('result top: dolls and stat bars together', () => {
  it('dolls and stat bars sit together above the pick table', () => {
    const fixture = JSON.parse(readFileSync('tests/fixtures/season.min.json', 'utf8')) as SeasonData;
    const { container } = render(<Results result={result()} inputs={inp({ specId: 72 })} locked={{}} lang="en" onChange={vi.fn()} ignored={[]}
      equippedAvgIlvl={null} data={fixture} profile={null} before={null} />);
    const top = container.querySelector('.result-top')!;
    expect(top.querySelector('.gear-compare')).toBeTruthy();
    expect(top.querySelector('.stat-bars')).toBeTruthy();
    const table = container.querySelector('table.picks')!;
    expect(top.compareDocumentPosition(table) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

describe('stats table', () => {
  it('is hidden from view (the bars show it) but kept for screen readers', () => {
    const { container } = render(<Results result={result()} inputs={inp()} locked={{}} lang="en" onChange={vi.fn()} ignored={[]} equippedAvgIlvl={null} />);
    const table = container.querySelector('table.stats')!;
    expect(table.closest('.sr-only')).toBeTruthy();
    expect(table.closest('[aria-hidden="true"]')).toBeNull();
  });
});

describe('result summary', () => {
  it('counts the targets hit, shows the item level and names what was missed', () => {
    render(<Results result={result({ deviation: { crit: 0.05, haste: -1.5, mastery: 0 } })} inputs={inp()} locked={{}} lang="en" onChange={vi.fn()} ignored={[]} equippedAvgIlvl={null} />);
    const sum = screen.getByTestId('result-summary');
    expect(sum.textContent).toContain('2/3targets hit');
    expect(sum.textContent).toContain('290.0avg item level');
    expect(sum.textContent).toContain('Haste −1.50%');
    expect(sum.textContent).not.toContain('Crit');
  });
  it('all hit: no missed list, green count', () => {
    render(<Results result={result({ deviation: { crit: 0.1, haste: -0.05, mastery: 0 } })} inputs={inp()} locked={{}} lang="uk" onChange={vi.fn()} ignored={[]} equippedAvgIlvl={null} />);
    const sum = screen.getByTestId('result-summary');
    expect(sum.textContent).toContain('3/3цілей влучено');
    expect(sum.querySelector('.sum-hit.all')).not.toBeNull();
    expect(sum.querySelector('.sum-miss')).toBeNull();
  });
  it('the lock button is a padlock icon that keeps its words for screen readers', () => {
    render(<Results result={result()} inputs={inp()} locked={{}} lang="en" onChange={vi.fn()} ignored={[]} equippedAvgIlvl={null} />);
    const btn = screen.getByRole('button', { name: 'Lock Head' });
    expect(btn.querySelector('svg')).not.toBeNull();
    expect(btn.getAttribute('title')).toBe('Lock');
  });
});

describe('trinket note', () => {
  const trinketPicks = (a: number, b: number) => result({
    picks: {
      ...result().picks,
      trinket1: pick(cand('w:7', 'trinket', {}, { itemId: a, name: 'Trinket A' })),
      trinket2: pick(cand('w:8', 'trinket', {}, { itemId: b, name: 'Trinket B' })),
    },
  });
  const ret = { id: 70, className: 'Paladin', name: 'Retribution', trinketMeta: { source: 'mythicstats', date: '2026-12-19', shares: { 1: 0.9, 2: 0.6, 3: 0.05 } } };
  const show = (r: SolveResult, spec: object, o: { lang?: 'en' | 'uk'; locked?: Partial<Record<Position, string>> } = {}) =>
    render(<Results result={r} inputs={inp({ specId: (spec as { id: number }).id })} locked={o.locked ?? {}} lang={o.lang ?? 'en'} onChange={vi.fn()} ignored={[]} equippedAvgIlvl={null}
      data={{ specs: [spec] } as unknown as SeasonData} />);

  it('says trinkets weigh a lot, that these are the meta ones, how to use your own, and links the ranking', () => {
    show(trinketPicks(1, 2), ret);
    const note = screen.getByTestId('trinket-note');
    expect(note.textContent).toMatch(/Trinkets weigh a lot in the result\. These are the ones top M\+ players wear \(mythicstats\.com, 2026-12-19\)\. Wear others\? Lock them and search again\./);
    const link = within(note).getByRole('link', { name: 'Trinket rankings for Retribution Paladin' });
    expect(link.getAttribute('href')).toBe('https://liquidarmory.com/trinket-tracker?wowClass=Paladin&wowSpec=Retribution');
    expect(link.getAttribute('target')).toBe('_blank');
  });

  it('does not claim the meta when a pick is outside it (fallback), unless the player locked it', () => {
    show(trinketPicks(1, 3), ret);
    expect(screen.getByTestId('trinket-note').textContent).not.toMatch(/top M\+ players/);
    cleanup();
    show(trinketPicks(1, 3), ret, { locked: { trinket2: 'w:8' } });
    expect(screen.getByTestId('trinket-note').textContent).toMatch(/top M\+ players/);
  });

  it('healers get QE Live; class names with spaces are encoded; Ukrainian text', () => {
    show(trinketPicks(1, 2), { ...ret, id: 65, name: 'Holy' }, { lang: 'uk' });
    const note = screen.getByTestId('trinket-note');
    expect(note.textContent).toMatch(/^Трінкети сильно впливають на підбір\. Тут ті, що носять топ-гравці M\+/);
    expect(within(note).getByRole('link').getAttribute('href')).toBe('https://www.questionablyepic.com/live/trinkets');
    expect(trinketRankingUrl({ id: 253, className: 'Hunter', name: 'Beast Mastery' })).toBe('https://liquidarmory.com/trinket-tracker?wowClass=Hunter&wowSpec=Beast+Mastery');
  });

  it('no trinkets in the set: no note', () => {
    show(result(), ret);
    expect(screen.queryByTestId('trinket-note')).toBeNull();
  });
});

describe('trinket note placement', () => {
  it('sits right after the summary, above the gear, as a banner', () => {
    const r = result({ picks: { ...result().picks, trinket1: pick(cand('w:7', 'trinket', {}, { itemId: 1 })), trinket2: pick(cand('w:8', 'trinket', {}, { itemId: 2 })) } });
    const spec = { id: 70, className: 'Paladin', name: 'Retribution', trinketMeta: { source: 'mythicstats', date: 'd', shares: { 1: 0.9, 2: 0.6 } } };
    render(<Results result={r} inputs={inp({ specId: 70 })} locked={{}} lang="en" onChange={vi.fn()} ignored={[]} equippedAvgIlvl={null} data={{ specs: [spec] } as unknown as SeasonData} />);
    const note = screen.getByTestId('trinket-note');
    expect(note.classList.contains('banner')).toBe(true);
    expect(note.previousElementSibling?.getAttribute('data-testid')).toBe('result-summary');
    expect(note.compareDocumentPosition(document.querySelector('table.picks')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

describe('no valid set: the plain reason', () => {
  const infeasible = () => result({ status: 'infeasible', picks: {} });
  const show = (o: { mode?: 'bag' | 'wishlist'; gaps?: { slots: Position[]; tierSlots: number } | null; ignored?: boolean; lang?: 'en' | 'uk' }) =>
    render(<Results result={infeasible()} inputs={inp({ mode: o.mode ?? 'bag' })} locked={{}} lang={o.lang ?? 'en'} onChange={vi.fn()}
      ignored={o.ignored ? [{ name: 'Platinum Star Band', itemId: 193708, reason: 'unknown_item' } as never] : []} equippedAvgIlvl={null} gaps={o.gaps ?? null} />);
  it('names the empty slots and, in bag mode, why (unknown items) and what to do', () => {
    show({ gaps: { slots: ['finger2', 'shoulder'], tierSlots: 5 }, ignored: true });
    const text = screen.getByRole('alert').textContent!;
    expect(text).toMatch(/^No valid set: nothing to wear in Ring 2, Shoulder/);
    expect(text).toMatch(/items from past seasons do not count/);
    expect(screen.getByTestId('old-gear').textContent).toBe("Items from past seasons are not counted (1): Platinum Star Band. Only this season's gear is used.");
    expect(screen.queryByText(/Ignored items/)).toBeNull();
    cleanup();
    show({ gaps: { slots: ['finger2'], tierSlots: 5 }, lang: 'uk' });
    expect(screen.getByRole('alert').textContent).toMatch(/^Немає сету: нічого вдягнути — Кільце 2\. «Із сумок» бере лише речі/);
  });
  it('too few tier slots for a 4-piece set', () => {
    show({ gaps: { slots: [], tierSlots: 3 } });
    expect(screen.getByRole('alert').textContent).toMatch(/tier pieces .* for only 3 slots/);
  });
  it('no known reason: the general text', () => {
    show({ gaps: { slots: [], tierSlots: 5 } });
    expect(screen.getByRole('alert').textContent).toMatch(/^No valid set: the available items cannot fill/);
  });
});

describe('past-season items', () => {
  it('one note in Ukrainian, each name once; other reasons stay in the list', () => {
    const ignored = [
      { name: 'Platinum Star Band', itemId: 1, reason: 'unknown_item' }, { name: 'Platinum Star Band', itemId: 1, reason: 'unknown_item' },
      { name: "Voidbreaker's Leyline Nexi", itemId: 2, reason: 'unknown_item' }, { name: 'Odd Ring', itemId: 3, reason: 'unknown_ilvl' },
    ] as never[];
    render(<Results result={result()} inputs={inp()} locked={{}} lang="uk" onChange={vi.fn()} ignored={ignored} equippedAvgIlvl={null} />);
    expect(screen.getByTestId('old-gear').textContent).toBe("Речі з минулих сезонів не враховуються (2): Platinum Star Band, Voidbreaker's Leyline Nexi. Сайт підбирає лише спорядження цього сезону.");
    expect(screen.getByRole('list', { name: 'Пропущені предмети' }).textContent).toBe('Odd Ring — невідомий рівень предмета');
  });
});

describe('past-season pick', () => {
  it('has a "Past season" badge', () => {
    const r = result({ picks: { ...result().picks, finger2: pick(cand('b:3', 'finger', {}, { name: 'Platinum Star Band', pastSeason: true, sourceKind: 'bag' })) } });
    render(<Results result={r} inputs={inp({ mode: 'bag' })} locked={{}} lang="en" onChange={vi.fn()} ignored={[]} equippedAvgIlvl={null} />);
    const row = screen.getAllByTestId('pick-row').find((tr) => tr.textContent!.includes('Platinum Star Band'))!;
    expect(within(row).getByText('Past season')).toBeTruthy();
    expect(screen.getAllByText('Past season')).toHaveLength(1);
  });
});

describe('Results: copy link and Mythic drops', () => {
  const show = (o: Partial<Inputs> = {}, r = result(), data?: SeasonData) =>
    render(<Results result={r} inputs={inp(o)} locked={{}} lang="en" onChange={vi.fn()} ignored={[]} equippedAvgIlvl={null} data={data} />);
  const clipboard = (writeText: (s: string) => Promise<void>) => Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });

  it('copies a link with the settings and without the SimC export', async () => {
    const write = vi.fn(async (_: string) => {});
    clipboard(write);
    show({ simcText: 'private', specId: 65 });
    fireEvent.click(screen.getByRole('button', { name: 'Copy link' }));
    expect(await screen.findByText('Copied')).toBeTruthy();
    expect(tryDecodeInputs(write.mock.calls[0][0].split('#')[1])).toMatchObject({ specId: 65, simcText: null, targets: { crit: 30 } });
  });
  it('shows the link when the browser refuses to copy', async () => {
    clipboard(async () => { throw new Error('denied'); });
    show();
    fireEvent.click(screen.getByRole('button', { name: 'Copy link' }));
    expect((await screen.findByLabelText('Link to this search') as HTMLInputElement).value).toContain('#');
  });
  it('no link in bag mode: the other person has no export', () => {
    show({ mode: 'bag' });
    expect(screen.queryByRole('button', { name: 'Copy link' })).toBeNull();
  });
  it('a raid drop above the Hero track is marked Mythic, others are not', () => {
    const real = JSON.parse(readFileSync('public/data/midnight-s2/season.json', 'utf8')) as SeasonData;
    const r = result();
    r.picks = {
      head: pick(cand('w:1', 'head', {}, { ilvl: 344, sourceLabel: 'Raid: A', sourceKind: 'raid' })),
      neck: pick(cand('w:2', 'neck', {}, { ilvl: 321, sourceLabel: 'Raid: B', sourceKind: 'raid' })),
    };
    show({ specId: 65 }, r, real);
    expect(screen.getByText('Raid: A (Mythic)')).toBeTruthy();
    expect(screen.getByText('Raid: B')).toBeTruthy();
  });
});
