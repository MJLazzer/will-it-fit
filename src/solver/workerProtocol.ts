import { solve } from './solve';
import type { SolveProblem, SolveResult } from './model';

/** Main thread → worker. */
export interface SolveRequest { problem: SolveProblem; }
/** Worker → main thread. */
export type SolveReply = { type: 'result'; result: SolveResult } | { type: 'error'; message: string };

/** What the worker does with one request; never throws. */
export async function solveReply(problem: SolveProblem): Promise<SolveReply> {
  try {
    return { type: 'result', result: await solve(problem) };
  } catch (e) {
    return { type: 'error', message: e instanceof Error ? e.message : String(e) };
  }
}
