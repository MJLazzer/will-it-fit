import { preloadHighs, solve } from './solve';
import type { SolveProblem, SolveResult } from './model';

/** Main thread → worker. */
export interface SolveRequest { problem: SolveProblem; }
/** Worker → main thread. `ready` is posted once, after HiGHS has loaded; then one reply per request. */
export type SolveReply = { type: 'ready' } | { type: 'result'; result: SolveResult } | { type: 'error'; message: string };

/** What the worker posts at start-up: ready once HiGHS has loaded, else the load error; never throws. */
export async function readyReply(): Promise<SolveReply> {
  try {
    await preloadHighs();
    return { type: 'ready' };
  } catch (e) {
    return { type: 'error', message: e instanceof Error ? e.message : String(e) };
  }
}

/** What the worker does with one request; never throws. */
export async function solveReply(problem: SolveProblem): Promise<SolveReply> {
  try {
    return { type: 'result', result: await solve(problem) };
  } catch (e) {
    return { type: 'error', message: e instanceof Error ? e.message : String(e) };
  }
}
