import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Position, SeasonData } from '../core/types';
import type { SolveResult } from '../solver/model';
import type { SolveReply, SolveRequest } from '../solver/workerProtocol';
import type { Key } from '../i18n';
import { tryParseSimc } from './derive';
import { buildProblem, problemError, type Gaps, type IgnoredEntry } from './problem';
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

/** The solver stops itself at 10 s; past this (counted from the worker's `ready`) the worker is assumed stuck. */
export const SOLVE_WATCHDOG_MS = 18000;
/** Before `ready` the worker is downloading the ~4 MB HiGHS wasm; slow connections get this long. */
export const SOLVER_LOAD_TIMEOUT_MS = 60000;

export type SolveError = { kind: 'timeout' } | { kind: 'loadTimeout' } | { kind: 'failed'; message: string };

export interface SolveState {
  /** Starts a run; returns the locked positions left out because their item is not available. */
  run(): Position[];
  running: boolean;
  result: SolveResult | null;
  /** The inputs the shown result was computed from (locks already pruned). */
  resultInputs: Inputs | null;
  /** Items left out of the last run (bag mode). */
  ignored: IgnoredEntry[];
  /** Wishlist items skipped in the last run (no scaling data at their level). */
  skipped: number;
  /** Locked positions dropped by the last run. */
  droppedLocks: Position[];
  /** Slots with nothing to wear and tier slots on offer in the last run (to explain "no valid set"). */
  gaps: Gaps | null;
  error: SolveError | null;
  /** Why Solve is disabled (i18n key), or null. */
  blocker: Key | null;
}

/** Runs the solver in a Web Worker. A new run terminates the one in flight. */
export function useSolve(inputs: Inputs, data: SeasonData, createWorker: () => WorkerLike = createSolverWorker): SolveState {
  const profile = useMemo(() => tryParseSimc(inputs.simcText), [inputs.simcText]);
  const blocker = problemError(inputs, data, profile);
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<SolveResult | null>(null);
  const [resultInputs, setResultInputs] = useState<Inputs | null>(null);
  const [ignored, setIgnored] = useState<IgnoredEntry[]>([]);
  const [skipped, setSkipped] = useState(0);
  const [droppedLocks, setDroppedLocks] = useState<Position[]>([]);
  const [gaps, setGaps] = useState<Gaps | null>(null);
  const [error, setError] = useState<SolveError | null>(null);
  const current = useRef<{ worker: WorkerLike; timer: ReturnType<typeof setTimeout> } | null>(null);

  const stop = () => {
    if (!current.current) return;
    clearTimeout(current.current.timer);
    current.current.worker.terminate();
    current.current = null;
  };
  useEffect(() => stop, []);

  const run = useCallback((): Position[] => {
    const built = buildProblem(inputs, data, profile);
    if ('error' in built) return [];
    stop();
    const w = createWorker();
    const snapshot: Inputs = { ...inputs, locked: built.problem.locked };
    const done = (fn: () => void) => {
      if (current.current?.worker !== w) return; // a newer run replaced this one
      stop();
      setRunning(false);
      fn();
    };
    w.onmessage = (e) => {
      const r = e.data as SolveReply;
      if (r.type === 'ready') {
        // HiGHS has loaded: swap the load timeout for the solve watchdog.
        if (current.current?.worker !== w) return;
        clearTimeout(current.current.timer);
        current.current.timer = setTimeout(() => done(() => setError({ kind: 'timeout' })), SOLVE_WATCHDOG_MS);
        return;
      }
      done(() => {
        if (r.type === 'result') { setResult(r.result); setResultInputs(snapshot); } else setError({ kind: 'failed', message: r.message });
      });
    };
    w.onerror = (e) => done(() => setError({ kind: 'failed', message: e.message || 'worker error' }));
    w.onmessageerror = () => done(() => setError({ kind: 'failed', message: 'could not read the solver reply' }));
    const timer = setTimeout(() => done(() => setError({ kind: 'loadTimeout' })), SOLVER_LOAD_TIMEOUT_MS);
    current.current = { worker: w, timer };
    setRunning(true);
    setError(null);
    setResult(null);
    setResultInputs(null);
    setIgnored(built.ignored);
    setSkipped(built.skipped);
    setDroppedLocks(built.droppedLocks);
    setGaps(built.gaps);
    try {
      w.postMessage({ problem: built.problem } satisfies SolveRequest);
    } catch (e) {
      done(() => setError({ kind: 'failed', message: e instanceof Error ? e.message : String(e) }));
    }
    return built.droppedLocks;
  }, [inputs, data, profile, createWorker]);

  return { run, running, result, resultInputs, ignored, skipped, droppedLocks, gaps, error, blocker };
}
