// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import { useState } from 'react';
import { readFileSync } from 'node:fs';
import { render, screen, cleanup, fireEvent, act, within } from '@testing-library/react';
import { SolvePanel } from '../../src/ui/SolvePanel';
import type { WorkerLike } from '../../src/ui/useSolve';
import { defaultInputs, type Inputs } from '../../src/ui/state';
import type { SeasonData } from '../../src/core/types';
import type { SolveResult } from '../../src/solver/model';

// One sticky bar holds what is clicked most: mode, buffs, sources, Find gear and the locked items.
const data = JSON.parse(readFileSync('tests/fixtures/season.min.json', 'utf8')) as SeasonData;
const base = (o: Partial<Inputs> = {}): Inputs => ({ ...defaultInputs(), specId: 72, raceId: 'human', level: 280, targets: { crit: 20 }, ...o });

class FakeWorker implements WorkerLike {
  onmessage: ((e: MessageEvent) => void) | null = null;
  onerror: ((e: ErrorEvent) => void) | null = null;
  onmessageerror: ((e: MessageEvent) => void) | null = null;
  postMessage() {}
  terminate() {}
}
const fakeResult = { status: 'optimal', picks: {}, flask: null, food: null, catalystUsed: 0, avgIlvl: 0, deviation: {},
  percents: { noBuffs: { crit: 0, haste: 0, mastery: 0, vers: 0 }, withBuffs: { crit: 0, haste: 0, mastery: 0, vers: 0 } } } as SolveResult;
const answer = (w: FakeWorker) => act(() => w.onmessage!({ data: { type: 'result', result: fakeResult } } as MessageEvent));

function H({ initial, workers, spy }: { initial: Inputs; workers: FakeWorker[]; spy?: (i: Inputs) => void }) {
  const [inputs, setInputs] = useState(initial);
  const onChange = (patch: Partial<Inputs>) => setInputs((prev) => { const next = { ...prev, ...patch }; spy?.(next); return next; });
  return <SolvePanel inputs={inputs} data={data} lang="en" onChange={onChange} createWorker={() => { const w = new FakeWorker(); workers.push(w); return w; }} />;
}
const bar = () => within(screen.getByRole('region', { name: 'Search settings' }));

afterEach(cleanup);

describe('control bar', () => {
  it('the bar has mode, buffs and sources switches and Find gear', () => {
    render(<H initial={base()} workers={[]} />);
    for (const name of ['Season wishlist', 'From bags', 'No buffs', 'With buffs', 'M+ and raid', 'M+ only', 'Find gear']) {
      expect(bar().getByRole('button', { name })).toBeTruthy();
    }
  });
  it('the switches explain themselves on a "?": buffs and sources hints, in English and Ukrainian', () => {
    const { rerender } = render(<SolvePanel inputs={base()} data={data} lang="en" onChange={() => {}} createWorker={() => new FakeWorker()} />);
    expect(bar().getByRole('img', { name: /Armory, murlok\.io and Raider\.IO show stats without buffs/ })).toBeTruthy();
    expect(bar().getByRole('img', { name: /M\+ only: dungeons and crafting/ })).toBeTruthy();
    rerender(<SolvePanel inputs={base()} data={data} lang="uk" onChange={() => {}} createWorker={() => new FakeWorker()} />);
    const ua = within(screen.getByRole('region', { name: 'Налаштування пошуку' }));
    expect(ua.getByRole('img', { name: /Armory, murlok\.io та Raider\.IO показують стати без баффів/ })).toBeTruthy();
    expect(ua.getByRole('button', { name: 'M+ і рейд' })).toBeTruthy();
    expect(ua.getByRole('button', { name: 'Тільки M+' })).toBeTruthy();
  });
  it('clicking a switch sets mode, buffs and sources', () => {
    let last: Inputs | null = null;
    render(<H initial={base()} workers={[]} spy={(i) => { last = i; }} />);
    expect(bar().getByRole('button', { name: 'M+ and raid' }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(bar().getByRole('button', { name: 'M+ only' }));
    expect(last!.sources).toBe('noRaid');
    fireEvent.click(bar().getByRole('button', { name: 'No buffs' }));
    expect(last!.column).toBe('noBuffs');
    fireEvent.click(bar().getByRole('button', { name: 'From bags' }));
    expect(last!.mode).toBe('bag');
  });
  it('sources switch is hidden in bag mode', () => {
    render(<H initial={base({ mode: 'bag' })} workers={[]} />);
    expect(bar().queryByRole('button', { name: 'M+ and raid' })).toBeNull();
  });
  it('bag mode without an export shows the blocker in the bar and starts nothing', () => {
    const workers: FakeWorker[] = [];
    render(<H initial={base({ mode: 'bag', simcText: '' })} workers={workers} />);
    const find = bar().getByRole('button', { name: 'Find gear' }) as HTMLButtonElement;
    expect(find.disabled).toBe(true);
    expect(bar().getByText(/SimC/)).toBeTruthy();
    expect(workers).toHaveLength(0);
  });
  it('locked items show as chips with a remove button; clear all', () => {
    let last: Inputs | null = null;
    render(<H initial={base({ locked: { head: 'w:1001', finger1: 'w:1002' } })} workers={[]} spy={(i) => { last = i; }} />);
    const remove = bar().getAllByRole('button', { name: /^Remove lock: / });
    expect(remove).toHaveLength(2);
    fireEvent.click(remove[0]);
    expect(Object.keys(last!.locked)).toHaveLength(1);
    fireEvent.click(bar().getByRole('button', { name: 'Clear all locks' }));
    expect(last!.locked).toEqual({});
  });
  it('a chip shows the item icon', () => {
    const { container } = render(<H initial={base({ locked: { head: 'w:1001' } })} workers={[]} />);
    expect(container.querySelector('.control-bar .chip img.item-icon')!.getAttribute('src')).toContain('/inv_test_1001.jpg');
  });
  it('no chips row when nothing is locked', () => {
    render(<H initial={base()} workers={[]} />);
    expect(bar().queryByRole('button', { name: 'Clear all locks' })).toBeNull();
  });
  it('an any-variant lock shows its item name and "(any variant)" on the chip', () => {
    const id = data.items.find((i) => i.id === 1001)!;
    render(<H initial={base({ locked: { head: 'w:1001*' } })} workers={[]} />);
    expect(bar().getByText(id.name)).toBeTruthy();
    expect(bar().getByText(/any variant/)).toBeTruthy();
  });
  it('flipping a bar switch after a result searches again', () => {
    const workers: FakeWorker[] = [];
    render(<H initial={base()} workers={workers} />);
    fireEvent.click(bar().getByRole('button', { name: 'Find gear' }));
    answer(workers[0]);
    fireEvent.click(bar().getByRole('button', { name: 'With buffs' }));
    expect(workers).toHaveLength(2);
    expect(screen.queryByText(/Inputs changed/)).toBeNull();
  });
  it('a switch flipped while a search runs searches again once it ends', () => {
    const workers: FakeWorker[] = [];
    render(<H initial={base()} workers={workers} />);
    fireEvent.click(bar().getByRole('button', { name: 'Find gear' }));
    answer(workers[0]);
    fireEvent.click(bar().getByRole('button', { name: 'M+ only' }));
    expect(workers).toHaveLength(2);
    fireEvent.click(bar().getByRole('button', { name: 'M+ and raid' }));
    answer(workers[1]);
    expect(workers).toHaveLength(3);
  });
  it('a switch before any result starts nothing', () => {
    const workers: FakeWorker[] = [];
    render(<H initial={base()} workers={workers} />);
    fireEvent.click(bar().getByRole('button', { name: 'With buffs' }));
    expect(workers).toHaveLength(0);
  });
});

describe('control bar: re-search edge cases', () => {
  function LockH({ workers, spy }: { workers: FakeWorker[]; spy?: (i: Inputs) => void }) {
    const [inputs, setInputs] = useState(base());
    const onChange = (patch: Partial<Inputs>) => setInputs((prev) => { const next = { ...prev, ...patch }; spy?.(next); return next; });
    return (
      <>
        <button type="button" onClick={() => onChange({ locked: { ...inputs.locked, finger1: 'w:1002' } })}>lock ring</button>
        <button type="button" onClick={() => onChange({ locked: { ...inputs.locked, head: 'w:1001' } })}>lock helm</button>
        <SolvePanel inputs={inputs} data={data} lang="en" onChange={onChange} createWorker={() => { const w = new FakeWorker(); workers.push(w); return w; }} />
      </>
    );
  }
  it('locks added out of slot order search once, not forever', () => {
    const workers: FakeWorker[] = [];
    render(<LockH workers={workers} />);
    fireEvent.click(bar().getByRole('button', { name: 'Find gear' }));
    answer(workers[0]);
    fireEvent.click(screen.getByText('lock ring'));
    answer(workers[1]);
    fireEvent.click(screen.getByText('lock helm'));
    answer(workers[2]);
    expect(workers).toHaveLength(3);
  });
  it('a switch flipped to try it keeps locks that do not fit: flipping back brings them back', () => {
    const workers: FakeWorker[] = [];
    let last: Inputs | null = null;
    render(<LockH workers={workers} spy={(i) => { last = i; }} />);
    fireEvent.click(bar().getByRole('button', { name: 'Find gear' }));
    answer(workers[0]);
    fireEvent.click(screen.getByText('lock helm')); // Test Helm drops in the raid
    answer(workers[1]);
    fireEvent.click(bar().getByRole('button', { name: 'M+ only' }));
    answer(workers[2]);
    expect(last!.locked.head).toBe('w:1001');
    expect(screen.getByText(/left out of this search/)).toBeTruthy();
    fireEvent.click(bar().getByRole('button', { name: 'M+ and raid' }));
    expect(workers).toHaveLength(4);
    answer(workers[3]);
    expect(workers).toHaveLength(4);
  });
});

describe('control bar: Find gear unlocking', () => {
  it('Find gear unlocks what is not available and does not search a second time', () => {
    const workers: FakeWorker[] = [];
    let last: Inputs | null = null;
    render(<H initial={base({ sources: 'noRaid', locked: { head: 'w:1001' } })} workers={workers} spy={(i) => { last = i; }} />);
    fireEvent.click(bar().getByRole('button', { name: 'Find gear' }));
    expect(last!.locked).toEqual({});
    answer(workers[0]);
    expect(workers).toHaveLength(1);
    expect(screen.getByText(/was unlocked/)).toBeTruthy();
  });
});

describe('control bar: hints', () => {
  it('the "?" hints can be reached with the keyboard', () => {
    render(<H initial={base()} workers={[]} />);
    for (const h of bar().getAllByRole('img')) expect(h.getAttribute('tabindex')).toBe('0');
  });
});
