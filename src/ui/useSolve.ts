import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { SeasonData } from '../core/types';
import type { SolveResult } from '../solver/model';
import type { SolveReply, SolveRequest } from '../solver/workerProtocol';
import type { Key } from '../i18n';
import { tryParseSimc } from './derive';
import { buildProblem, problemError, type IgnoredEntry } from './problem';
import type { Inputs } from './state';

/** The part of a Worker useSolve needs (a fake in tests). */
export interface WorkerLike {
  onmessage: ((e: MessageEvent) => void) | null;
  onerror: ((e: ErrorEvent) => void) | null;
  onmessageerror: ((e: MessageEvent) => void) | null;
  postMessage(m: unknown): void;
  terminate(): void;
}

export const createSolverWorker = (): WorkerLike =>
  new Worker(new URL('../solver/worker.ts', import.meta.url), { type: 'module' });

export interface SolveState {
  run(): void;
  running: boolean;
  result: SolveResult | null;
  /** Items left out of the last run (bag mode). */
  ignored: IgnoredEntry[];
  /** Wishlist items skipped in the last run (no scaling data at their level). */
  skipped: number;
  /** Solver or worker failure of the last run (untranslated detail). */
  error: string | null;
  /** Why Solve is disabled (i18n key), or null. */
  blocker: Key | null;
}

/** Runs the solver in a Web Worker. A new run terminates the one in flight. */
export function useSolve(inputs: Inputs, data: SeasonData, createWorker: () => WorkerLike = createSolverWorker): SolveState {
  const profile = useMemo(() => tryParseSimc(inputs.simcText), [inputs.simcText]);
  const blocker = problemError(inputs, data, profile);
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<SolveResult | null>(null);
  const [ignored, setIgnored] = useState<IgnoredEntry[]>([]);
  const [skipped, setSkipped] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const current = useRef<WorkerLike | null>(null);

  const stop = () => { current.current?.terminate(); current.current = null; };
  useEffect(() => stop, []);

  const run = useCallback(() => {
    const built = buildProblem(inputs, data, profile);
    if ('error' in built) return;
    stop();
    const w = createWorker();
    current.current = w;
    const done = (fn: () => void) => {
      if (current.current !== w) return; // a newer run replaced this one
      stop();
      setRunning(false);
      fn();
    };
    w.onmessage = (e) => done(() => {
      const r = e.data as SolveReply;
      if (r.type === 'result') setResult(r.result); else setError(r.message);
    });
    w.onerror = (e) => done(() => setError(e.message || 'worker error'));
    w.onmessageerror = () => done(() => setError('could not read the solver reply'));
    setRunning(true);
    setError(null);
    setResult(null);
    setIgnored(built.ignored);
    setSkipped(built.skipped);
    w.postMessage({ problem: built.problem } satisfies SolveRequest);
  }, [inputs, data, profile, createWorker]);

  return { run, running, result, ignored, skipped, error, blocker };
}
