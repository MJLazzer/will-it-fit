// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest';
import { useState } from 'react';
import { readFileSync } from 'node:fs';
import { render, screen, cleanup, fireEvent, act } from '@testing-library/react';
import { SolvePanel } from '../../src/ui/SolvePanel';
import { SOLVE_WATCHDOG_MS, type WorkerLike } from '../../src/ui/useSolve';
import { defaultInputs, type Inputs } from '../../src/ui/state';
import type { SeasonData } from '../../src/core/types';
import type { SolveResult } from '../../src/solver/model';
import { currentPercents } from '../../src/ui/derive';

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

function Harness({ initial, workers, spy }: { initial: Inputs; workers: FakeWorker[]; spy?: (i: Inputs) => void }) {
  const [inputs, setInputs] = useState(initial);
  const onChange = (patch: Partial<Inputs>) => setInputs((prev) => { const next = { ...prev, ...patch }; spy?.(next); return next; });
  return (
    <>
      <button type="button" onClick={() => onChange({ targets: { crit: 25 } })}>edit</button>
      <SolvePanel inputs={inputs} data={data} lang="en" onChange={onChange} createWorker={() => { const w = new FakeWorker(); workers.push(w); return w; }} />
    </>
  );
}

afterEach(cleanup);

describe('SolvePanel', () => {
  it('shows locked items without a result; unlock one and clear all', () => {
    const spy = vi.fn();
    render(<Harness initial={base({ locked: { head: 'w:1001', finger1: 'w:1002', main_hand: 'w:1003:crit-haste~cat' } })} workers={[]} spy={spy} />);
    expect(screen.getByText('Test Helm')).toBeTruthy();
    expect(screen.getByText('Test Sword')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Remove lock: Head' }));
    expect(spy).toHaveBeenLastCalledWith(expect.objectContaining({ locked: { finger1: 'w:1002', main_hand: 'w:1003:crit-haste~cat' } }));
    fireEvent.click(screen.getByRole('button', { name: 'Clear all locks' }));
    expect(spy).toHaveBeenLastCalledWith(expect.objectContaining({ locked: {} }));
    expect(screen.queryByRole('button', { name: 'Clear all locks' })).toBeNull();
  });
  it('a run prunes unavailable locks and says so', () => {
    const spy = vi.fn();
    const workers: FakeWorker[] = [];
    render(<Harness initial={base({ locked: { head: 'w:1001', neck: 'b:3' } })} workers={workers} spy={spy} />);
    fireEvent.click(screen.getByRole('button', { name: 'Find gear' }));
    expect(spy).toHaveBeenLastCalledWith(expect.objectContaining({ locked: { head: 'w:1001' } }));
    expect(screen.getByText(/1 locked item is not available/)).toBeTruthy();
  });
  it('marks the result stale when inputs change', () => {
    const workers: FakeWorker[] = [];
    render(<Harness initial={base()} workers={workers} />);
    fireEvent.click(screen.getByRole('button', { name: 'Find gear' }));
    act(() => workers[0].onmessage!({ data: { type: 'result', result: fakeResult } } as MessageEvent));
    expect(screen.queryByText(/Inputs changed/)).toBeNull();
    fireEvent.click(screen.getByText('edit'));
    expect(screen.getByText(/Inputs changed/)).toBeTruthy();
  });
  it('timeout message', () => {
    vi.useFakeTimers();
    try {
      const workers: FakeWorker[] = [];
      render(<Harness initial={base()} workers={workers} />);
      fireEvent.click(screen.getByRole('button', { name: 'Find gear' }));
      act(() => workers[0].onmessage!({ data: { type: 'ready' } } as MessageEvent));
      act(() => { vi.advanceTimersByTime(SOLVE_WATCHDOG_MS + 1000); });
      expect(screen.getByRole('alert').textContent).toMatch(/took too long/);
    } finally { vi.useRealTimers(); }
  });
  it('load timeout message when the solver never becomes ready', () => {
    vi.useFakeTimers();
    try {
      const workers: FakeWorker[] = [];
      render(<Harness initial={base()} workers={workers} />);
      fireEvent.click(screen.getByRole('button', { name: 'Find gear' }));
      act(() => { vi.advanceTimersByTime(60001); });
      expect(screen.getByRole('alert').textContent).toMatch(/still loading or failed to load/);
    } finally { vi.useRealTimers(); }
  });
});

describe('SolvePanel: a stale result shows the inputs it was computed from', () => {
  it('target column keeps the old target after an edit', () => {
    const workers: FakeWorker[] = [];
    render(<Harness initial={base()} workers={workers} />);
    fireEvent.click(screen.getByRole('button', { name: 'Find gear' }));
    const head = { candidate: { id: 'w:1001', baseId: 'w:1001', itemId: 1001, name: 'Test Helm', slot: 'head', ilvl: 280, rating: { crit: 0, haste: 0, mastery: 0, vers: 0 },
      catalyzed: false, isTier: false, uniqueGroup: null, embellished: false, sockets: 0, canAddSocket: false, sourceLabel: 'R', weaponType: null, mainHandOnly: false },
      gems: [], addedSocket: false, enchant: null };
    act(() => workers[0].onmessage!({ data: { type: 'result', result: { ...fakeResult, picks: { head }, deviation: { crit: -1 } } } } as MessageEvent));
    expect(screen.getByRole('row', { name: /^Crit/ }).textContent).toMatch(/20\.00%/);
    fireEvent.click(screen.getByText('edit'));
    expect(screen.getByText(/Inputs changed/)).toBeTruthy();
    const row = screen.getByRole('row', { name: /^Crit/ }).textContent!;
    expect(row).toMatch(/20\.00%/);
    expect(row).not.toMatch(/25\.00%/);
  });
});

describe('SolvePanel: talent warning next to the results', () => {
  it('shown with a result computed without talents', () => {
    const workers: FakeWorker[] = [];
    render(<Harness initial={base()} workers={workers} />);
    expect(screen.queryByText(/may differ from the game/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Find gear' }));
    act(() => workers[0].onmessage!({ data: { type: 'result', result: fakeResult } } as MessageEvent));
    expect(screen.getByText(/may differ from the game/)).toBeTruthy();
  });
});

describe('SolvePanel: comparison with what you wear', () => {
  it('solvePanel passes the current percentages as before, and shows two dolls', () => {
    const normal = readFileSync('tests/fixtures/simc/normal.txt', 'utf8');
    const workers: FakeWorker[] = [];
    const inputs = base({ simcText: normal, column: 'noBuffs' });
    const { container } = render(<Harness initial={inputs} workers={workers} />);
    fireEvent.click(screen.getByRole('button', { name: 'Find gear' }));
    const head = { candidate: { id: 'w:1001', baseId: 'w:1001', itemId: 1001, name: 'Test Helm', slot: 'head', ilvl: 280, rating: { crit: 0, haste: 0, mastery: 0, vers: 0 },
      catalyzed: false, isTier: false, uniqueGroup: null, embellished: false, sockets: 0, canAddSocket: false, sourceLabel: 'R', weaponType: null, mainHandOnly: false, icon: '', quality: 4 },
      gems: [], addedSocket: false, enchant: null };
    act(() => workers[0].onmessage!({ data: { type: 'result', result: { ...fakeResult, picks: { head } } } } as MessageEvent));
    const crit = currentPercents(inputs, data)!.pct.crit;
    expect(container.querySelector('.stat-bars .was')!.textContent).toBe(`${crit.toFixed(2)}%`);
    expect(container.querySelectorAll('.doll')).toHaveLength(2);
  });
});

describe('Locked items: what it is for', () => {
  it('explains the panel in plain words, also with nothing locked', () => {
    render(<Harness initial={base()} workers={[]} />);
    expect(screen.getByText(/Want a specific item.*builds the rest of the set around it/)).toBeTruthy();
  });
});

describe('locks re-solve on their own', () => {
  function LockHarness({ workers }: { workers: FakeWorker[] }) {
    const [inputs, setInputs] = useState(base());
    const onChange = (patch: Partial<Inputs>) => setInputs((prev) => ({ ...prev, ...patch }));
    return (
      <>
        <button type="button" onClick={() => onChange({ locked: { head: 'w:1001' } })}>lock helm</button>
        <button type="button" onClick={() => onChange({ targets: { crit: 25 } })}>edit</button>
        <SolvePanel inputs={inputs} data={data} lang="en" onChange={onChange} createWorker={() => { const w = new FakeWorker(); workers.push(w); return w; }} />
      </>
    );
  }
  it('a lock change after a result starts a new search, no stale banner', () => {
    const workers: FakeWorker[] = [];
    render(<LockHarness workers={workers} />);
    fireEvent.click(screen.getByRole('button', { name: 'Find gear' }));
    act(() => workers[0].onmessage!({ data: { type: 'result', result: fakeResult } } as MessageEvent));
    fireEvent.click(screen.getByText('lock helm'));
    expect(workers).toHaveLength(2);
    expect(screen.queryByText(/Inputs changed/)).toBeNull();
  });
  it('a lock change before any result starts nothing', () => {
    const workers: FakeWorker[] = [];
    render(<LockHarness workers={workers} />);
    fireEvent.click(screen.getByText('lock helm'));
    expect(workers).toHaveLength(0);
  });
  it('other edits still wait for the button', () => {
    const workers: FakeWorker[] = [];
    render(<LockHarness workers={workers} />);
    fireEvent.click(screen.getByRole('button', { name: 'Find gear' }));
    act(() => workers[0].onmessage!({ data: { type: 'result', result: fakeResult } } as MessageEvent));
    fireEvent.click(screen.getByText('edit'));
    expect(workers).toHaveLength(1);
    expect(screen.getByText(/Inputs changed/)).toBeTruthy();
  });
});

describe('lock changed while a search runs', () => {
  it('searches again once the running search ends', () => {
    const workers: FakeWorker[] = [];
    function H() {
      const [inputs, setInputs] = useState(base());
      const onChange = (patch: Partial<Inputs>) => setInputs((prev) => ({ ...prev, ...patch }));
      return (<><button type="button" onClick={() => onChange({ locked: { head: 'w:1001' } })}>lock helm</button>
        <SolvePanel inputs={inputs} data={data} lang="en" onChange={onChange} createWorker={() => { const w = new FakeWorker(); workers.push(w); return w; }} /></>);
    }
    render(<H />);
    fireEvent.click(screen.getByRole('button', { name: 'Find gear' }));
    act(() => workers[0].onmessage!({ data: { type: 'result', result: fakeResult } } as MessageEvent));
    fireEvent.click(screen.getByText('lock helm'));
    expect(workers).toHaveLength(2);
    act(() => workers[1].onmessage!({ data: { type: 'result', result: fakeResult } } as MessageEvent));
    expect(workers).toHaveLength(2);
  });
});

describe('SolvePanel: before the first search', () => {
  it('shows three steps and ticks the ones already done', () => {
    render(<Harness initial={base({ targets: {} })} workers={[]} />);
    const steps = [...screen.getByTestId('empty-state').querySelectorAll('li')];
    expect(steps.map((s) => s.classList.contains('done'))).toEqual([true, false, false]);
  });
  it('goes away once a result is shown', () => {
    const workers: FakeWorker[] = [];
    render(<Harness initial={base()} workers={workers} />);
    expect(screen.getByTestId('empty-state')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Find gear' }));
    act(() => workers[0].onmessage!({ data: { type: 'result', result: fakeResult } } as MessageEvent));
    expect(screen.queryByTestId('empty-state')).toBeNull();
  });
});

describe('Locked items: a panel title like the others', () => {
  it('is a level-2 heading that names the panel', () => {
    render(<Harness initial={base()} workers={[]} />);
    expect(screen.getByRole('heading', { level: 2, name: 'Locked items' })).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Locked items' })).toBeTruthy();
  });
});

describe('SolvePanel: after Find gear', () => {
  it('says it is searching on the button, then moves focus to the results', () => {
    const workers: FakeWorker[] = [];
    render(<Harness initial={base()} workers={workers} />);
    fireEvent.click(screen.getByRole('button', { name: 'Find gear' }));
    expect((screen.getByRole('button', { name: 'Searching…' }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByTestId('search-status').textContent).toMatch(/Searching/);
    act(() => workers[0].onmessage!({ data: { type: 'result', result: fakeResult } } as MessageEvent));
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Results' }));
  });
  it('a search started by a lock leaves focus alone', () => {
    const workers: FakeWorker[] = [];
    render(<Harness initial={base({ locked: { head: 'w:1001' } })} workers={workers} />);
    fireEvent.click(screen.getByRole('button', { name: 'Find gear' }));
    act(() => workers[0].onmessage!({ data: { type: 'result', result: fakeResult } } as MessageEvent));
    (document.activeElement as HTMLElement).blur();
    fireEvent.click(screen.getByRole('button', { name: 'Clear all locks' }));
    act(() => workers[1].onmessage!({ data: { type: 'result', result: fakeResult } } as MessageEvent));
    expect(document.activeElement).toBe(document.body);
  });
});
