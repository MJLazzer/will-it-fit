// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { renderHook, act } from '@testing-library/react';
import { useSolve, SOLVE_WATCHDOG_MS, SOLVER_LOAD_TIMEOUT_MS, type WorkerLike } from '../../src/ui/useSolve';
import { readyReply, solveReply } from '../../src/solver/workerProtocol';
import { setHighsLoader, type HighsLike } from '../../src/solver/solve';
import { defaultInputs, type Inputs } from '../../src/ui/state';
import type { SeasonData } from '../../src/core/types';
import type { SolveProblem, SolveResult } from '../../src/solver/model';

const data = JSON.parse(readFileSync('tests/fixtures/season.min.json', 'utf8')) as SeasonData;
const inp = (o: Partial<Inputs> = {}): Inputs => ({ ...defaultInputs(), specId: 72, raceId: 'human', targets: { crit: 20 }, ...o });

class FakeWorker implements WorkerLike {
  posted: unknown[] = [];
  terminated = false;
  onmessage: ((e: MessageEvent) => void) | null = null;
  onerror: ((e: ErrorEvent) => void) | null = null;
  onmessageerror: ((e: MessageEvent) => void) | null = null;
  postMessage(m: unknown) { this.posted.push(m); }
  terminate() { this.terminated = true; }
  reply(data: unknown) { this.onmessage?.({ data } as MessageEvent); }
}
const fakeResult = { status: 'optimal', picks: {}, flask: null, food: null, catalystUsed: 0, avgIlvl: 0, deviation: {},
  percents: { noBuffs: { crit: 0, haste: 0, mastery: 0, vers: 0 }, withBuffs: { crit: 0, haste: 0, mastery: 0, vers: 0 } } } as SolveResult;

function setup(inputs: Inputs) {
  const workers: FakeWorker[] = [];
  const create = () => { const w = new FakeWorker(); workers.push(w); return w; };
  const hook = renderHook(() => useSolve(inputs, data, create));
  return { workers, hook };
}

describe('useSolve', () => {
  it('blocker when inputs are incomplete; run does nothing', () => {
    const { workers, hook } = setup(inp({ specId: null }));
    expect(hook.result.current.blocker).toBe('solveNeedSpec');
    act(() => hook.result.current.run());
    expect(workers).toHaveLength(0);
  });
  it('posts the problem and stores the result', () => {
    const { workers, hook } = setup(inp());
    expect(hook.result.current.blocker).toBeNull();
    act(() => hook.result.current.run());
    expect(hook.result.current.running).toBe(true);
    const msg = workers[0].posted[0] as { problem: SolveProblem };
    expect(msg.problem.targets).toEqual({ crit: 20 });
    act(() => workers[0].reply({ type: 'result', result: fakeResult }));
    expect(hook.result.current.running).toBe(false);
    expect(hook.result.current.result).toBe(fakeResult);
    expect(hook.result.current.error).toBeNull();
    expect(workers[0].terminated).toBe(true);
  });
  it('reports a solver error and worker errors', () => {
    const { workers, hook } = setup(inp());
    act(() => hook.result.current.run());
    act(() => workers[0].reply({ type: 'error', message: 'boom' }));
    expect(hook.result.current.error).toEqual({ kind: 'failed', message: 'boom' });
    expect(hook.result.current.running).toBe(false);
    act(() => hook.result.current.run());
    act(() => workers[1].onerror?.({ message: 'crashed' } as ErrorEvent));
    expect(hook.result.current.error).toEqual({ kind: 'failed', message: 'crashed' });
    act(() => hook.result.current.run());
    act(() => workers[2].onmessageerror?.({} as MessageEvent));
    expect(hook.result.current.error).toBeTruthy();
    expect(hook.result.current.running).toBe(false);
  });
  it('a new run terminates the one in flight and ignores its late reply', () => {
    const { workers, hook } = setup(inp());
    act(() => hook.result.current.run());
    act(() => hook.result.current.run());
    expect(workers[0].terminated).toBe(true);
    act(() => workers[0].reply({ type: 'result', result: { ...fakeResult, avgIlvl: 1 } }));
    expect(hook.result.current.result).toBeNull();
    expect(hook.result.current.running).toBe(true);
    act(() => workers[1].reply({ type: 'result', result: fakeResult }));
    expect(hook.result.current.result).toBe(fakeResult);
  });
  it('terminates the worker on unmount', () => {
    const { workers, hook } = setup(inp());
    act(() => hook.result.current.run());
    hook.unmount();
    expect(workers[0].terminated).toBe(true);
  });
});

afterEach(() => vi.useRealTimers());

describe('useSolve: watchdog, locks, snapshot', () => {
  it('terminates a worker that never answers after it is ready and reports a timeout', () => {
    vi.useFakeTimers();
    const { workers, hook } = setup(inp());
    act(() => hook.result.current.run());
    act(() => workers[0].reply({ type: 'ready' }));
    act(() => { vi.advanceTimersByTime(SOLVE_WATCHDOG_MS - 1); });
    expect(hook.result.current.running).toBe(true);
    act(() => { vi.advanceTimersByTime(2); });
    expect(workers[0].terminated).toBe(true);
    expect(hook.result.current.running).toBe(false);
    expect(hook.result.current.error).toEqual({ kind: 'timeout' });
  });
  it('a reply clears the watchdog', () => {
    vi.useFakeTimers();
    const { workers, hook } = setup(inp());
    act(() => hook.result.current.run());
    act(() => workers[0].reply({ type: 'result', result: fakeResult }));
    act(() => { vi.advanceTimersByTime(SOLVE_WATCHDOG_MS * 2); });
    expect(hook.result.current.error).toBeNull();
    expect(hook.result.current.result).toBe(fakeResult);
  });
  it('run returns the dropped lock positions and keeps a pruned snapshot of the inputs', () => {
    const inputs = inp({ level: 280, locked: { head: 'w:1001', neck: 'b:3' } });
    const { workers, hook } = setup(inputs);
    let dropped: unknown;
    act(() => { dropped = hook.result.current.run(); });
    expect(dropped).toEqual(['neck']);
    expect(hook.result.current.droppedLocks).toEqual(['neck']);
    act(() => workers[0].reply({ type: 'result', result: fakeResult }));
    expect(hook.result.current.resultInputs).toEqual({ ...inputs, locked: { head: 'w:1001' } });
  });
});

describe('solveReply', () => {
  it('turns a solver exception into an error reply', async () => {
    const bad = { candidates: [] } as unknown as SolveProblem;
    const r = await solveReply(bad);
    expect(r.type).toBe('error');
  });
});

describe('useSolve: solver load vs solve watchdog', () => {
  it('before ready only the long load timeout runs, with its own error', () => {
    vi.useFakeTimers();
    const { workers, hook } = setup(inp());
    act(() => hook.result.current.run());
    act(() => { vi.advanceTimersByTime(SOLVE_WATCHDOG_MS + 1000); });
    expect(hook.result.current.running).toBe(true);
    expect(hook.result.current.error).toBeNull();
    act(() => { vi.advanceTimersByTime(SOLVER_LOAD_TIMEOUT_MS - SOLVE_WATCHDOG_MS - 1001); });
    expect(hook.result.current.running).toBe(true);
    act(() => { vi.advanceTimersByTime(2); });
    expect(hook.result.current.error).toEqual({ kind: 'loadTimeout' });
    expect(workers[0].terminated).toBe(true);
    expect(hook.result.current.running).toBe(false);
  });
  it('ready stops the load timeout and starts the 15 s watchdog', () => {
    vi.useFakeTimers();
    const { workers, hook } = setup(inp());
    act(() => hook.result.current.run());
    act(() => { vi.advanceTimersByTime(SOLVER_LOAD_TIMEOUT_MS - 1000); });
    act(() => workers[0].reply({ type: 'ready' }));
    act(() => { vi.advanceTimersByTime(SOLVE_WATCHDOG_MS - 1); });
    expect(hook.result.current.error).toBeNull();
    expect(hook.result.current.running).toBe(true);
    act(() => { vi.advanceTimersByTime(2); });
    expect(hook.result.current.error).toEqual({ kind: 'timeout' });
  });
  it('a result after ready is stored and clears every timer', () => {
    vi.useFakeTimers();
    const { workers, hook } = setup(inp());
    act(() => hook.result.current.run());
    act(() => workers[0].reply({ type: 'ready' }));
    act(() => workers[0].reply({ type: 'result', result: fakeResult }));
    act(() => { vi.advanceTimersByTime(SOLVER_LOAD_TIMEOUT_MS * 2); });
    expect(hook.result.current.error).toBeNull();
    expect(hook.result.current.result).toBe(fakeResult);
  });
});

describe('readyReply (worker start-up)', () => {
  it('ready once HiGHS loads, error when it fails', async () => {
    setHighsLoader(async () => ({ solve: () => ({ Status: 'Optimal', Columns: {} }) }) as HighsLike);
    expect(await readyReply()).toEqual({ type: 'ready' });
    setHighsLoader(async () => { throw new Error('wasm 404'); });
    expect(await readyReply()).toEqual({ type: 'error', message: 'wasm 404' });
    setHighsLoader(async () => (await (await import('highs')).default()) as unknown as HighsLike);
  });
});
