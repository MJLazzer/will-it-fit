// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { renderHook, act } from '@testing-library/react';
import { useSolve, type WorkerLike } from '../../src/ui/useSolve';
import { solveReply } from '../../src/solver/workerProtocol';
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
    expect(hook.result.current.error).toBe('boom');
    expect(hook.result.current.running).toBe(false);
    act(() => hook.result.current.run());
    act(() => workers[1].onerror?.({ message: 'crashed' } as ErrorEvent));
    expect(hook.result.current.error).toBe('crashed');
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

describe('solveReply', () => {
  it('turns a solver exception into an error reply', async () => {
    const bad = { candidates: [] } as unknown as SolveProblem;
    const r = await solveReply(bad);
    expect(r.type).toBe('error');
  });
});
