import { useEffect, useMemo, useRef, type ReactNode } from 'react';
import { useStickyTop } from './useStickyTop';
import type { SeasonData } from '../core/types';
import { POSITIONS } from '../solver/model';
import { t, tf, type Key, type Lang } from '../i18n';
import { currentPercents, tryParseSimc } from './derive';
import { ItemPicker } from './ItemPicker';
import { ControlBar } from './ControlBar';
import { equippedAvgIlvl, sameInputs } from './problem';
import { hitCount, Results } from './Results';
import { AccuracyNotes } from './AccuracyNotes';
import { createSolverWorker, useSolve, type WorkerLike } from './useSolve';
import type { Inputs } from './state';

interface Props {
  inputs: Inputs; data: SeasonData; lang: Lang;
  onChange: (patch: Partial<Inputs>) => void;
  createWorker?: () => WorkerLike;
  /** A number field shows an error: its text is not in `inputs`, so searching now would use an older value. */
  fieldError?: boolean;
  /** The character and target panels, and the options: placed so the page order is the reading order. */
  settings?: ReactNode; options?: ReactNode;
}

/** How to lock an item, and the picker for one. The locked items themselves show as chips in the control bar. */
function LockedItems({ inputs, data, lang, onChange }: Props) {
  return (
    <div className="locked-items">
      <h2 id="locked-title" className="locked-title">
        <svg width="18" height="18" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
          <rect x="3" y="7" width="10" height="7" rx="1.5" fill="currentColor" />
          <path d="M5 7V5a3 3 0 0 1 6 0v2" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
        {t('lockedTitle', lang)}
      </h2>
      <p className="hint">{t('lockedHint', lang)}</p>
      <ItemPicker inputs={inputs} data={data} lang={lang} onChange={onChange} />
    </div>
  );
}

/** Before the first search: the three steps, each ticked once it is done. */
function EmptyState({ inputs, lang }: { inputs: Inputs; lang: Lang }) {
  const steps: { key: Key; done: boolean }[] = [
    { key: 'emptyStep1', done: inputs.specId !== null && inputs.raceId !== null },
    { key: 'emptyStep2', done: Object.values(inputs.targets).some((v) => typeof v === 'number') },
    { key: 'emptyStep3', done: false },
  ];
  return (
    <section className="panel empty-state" data-testid="empty-state" aria-labelledby="empty-title">
      <h2 id="empty-title">{t('emptyTitle', lang)}</h2>
      <ol className="steps">
        {steps.map((s, i) => (
          <li key={s.key} className={s.done ? 'done' : undefined}>
            <span className="step-n" aria-hidden="true">{s.done ? '✓' : i + 1}</span>{t(s.key, lang)}
          </li>
        ))}
      </ol>
      <div className="empty-ghost" aria-hidden="true">
        <div className="ghost-doll">{Array.from({ length: 16 }, (_, i) => <i key={i} />)}</div>
        <div className="ghost-bars">{[72, 88, 60, 40].map((w, i) => <i key={i} style={{ width: `${w}%` }} />)}</div>
      </div>
      <p className="field-hint">{t('emptyNote', lang)}</p>
    </section>
  );
}

/** Solve button, run state, locks and the results view. */
export function SolvePanel(props: Props) {
  const { inputs, data, lang, onChange, createWorker = createSolverWorker } = props;
  const { run, running, result, resultInputs, ignored, droppedLocks, gaps, error, blocker: problemBlocker } = useSolve(inputs, data, createWorker);
  // The red field comes first: it is what the user just typed, and other reasons may only follow from it.
  const blocker = props.fieldError ? 'solveFixField' : problemBlocker;
  const stale = result !== null && resultInputs !== null && !sameInputs(inputs, resultInputs);
  // The result is shown with the inputs it was computed from, so a stale result does not mix old and new values.
  const shown = resultInputs ?? inputs;
  const shownProfile = useMemo(() => tryParseSimc(shown.simcText), [shown.simcText]);
  const resultsCol = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLElement>(null);
  useStickyTop(resultsCol, bar);
  const equippedAvg = useMemo(() => (shownProfile ? equippedAvgIlvl(shownProfile, data) : null), [shownProfile, data]);
  // "Now" stats for the bars: the same values as next to the targets, for the inputs the result was computed with.
  const before = useMemo(() => currentPercents(shown, data)?.pct ?? null, [shown, data]);

  // The bar's switches and the locks, as one string; slots in a fixed order, so lock order does not matter.
  const barKey = (i: Inputs) => JSON.stringify([POSITIONS.map((p) => i.locked[p] ?? null), i.mode, i.column, i.sources]);
  const lastRunKey = useRef<string | null>(null);
  // Locks the last search left out but kept (it was started by a switch or lock change, not by Find gear).
  const keptDropped = useRef(false);

  // Find gear was pressed: once the search ends, go to the result (on phones it is several screens down).
  const goToResult = useRef(false);
  const pressSolve = () => { goToResult.current = true; start(); };
  useEffect(() => {
    const col = resultsCol.current;
    if (running || !col) return;
    col.style.minHeight = '';
    if (!goToResult.current || (!result && !error)) return;
    goToResult.current = false;
    const target = col.querySelector<HTMLElement>('#results-title') ?? col;
    target.focus({ preventScroll: true });
    const top = target.getBoundingClientRect().top;
    if (top >= 0 && top <= window.innerHeight * 0.6) return;
    // Below the part of the bar that stays on screen (on phones its switches scroll away, see .control-bar).
    const pinned = bar.current ? bar.current.offsetHeight + (parseFloat(getComputedStyle(bar.current).top) || 0) : 0;
    window.scrollTo({ top: window.scrollY + top - pinned - 20 });
  }, [running, result, error]);

  /** `prune`: Find gear unlocks what is not available; a search started by a switch only leaves it out, so flipping back brings it back. */
  const start = (prune = true) => {
    lastRunKey.current = barKey(inputs);
    // The old result goes away while searching: keep its height, so the page does not jump under the reader.
    if (resultsCol.current) resultsCol.current.style.minHeight = `${resultsCol.current.offsetHeight}px`;
    const dropped = run();
    keptDropped.current = !prune && dropped.length > 0;
    if (prune && dropped.length) {
      const locked = { ...inputs.locked };
      for (const pos of dropped) delete locked[pos];
      lastRunKey.current = barKey({ ...inputs, locked }); // the unlocking is part of this search, not a new change
      onChange({ locked });
    }
  };

  // Locks and the bar's switches (mode, buffs, sources) are flipped to see the new set: once a result is shown,
  // search again at once. Other edits still wait for the button, so typing a number does not start a search per key.
  const liveKey = barKey(inputs);
  useEffect(() => {
    if (result !== null && !running && error === null && blocker === null && lastRunKey.current !== null && liveKey !== lastRunKey.current) start(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveKey, running]);

  // Read out by screen readers: that a search runs, and what it found.
  const found = result && Object.keys(result.picks).length > 0 ? hitCount(result, shown, data) : null;
  const spoken = running ? t('solving', lang) : found ? tf('solveDone', lang, { hit: found.hit, total: found.total, ilvl: result!.avgIlvl.toFixed(1) }) : '';

  return (
    <>
      <ControlBar inputs={inputs} data={data} lang={lang} onChange={onChange} onSolve={pressSolve} running={running} blocker={blocker} barRef={bar} />
      <p className="sr-only" role="status" data-testid="search-status">{spoken}</p>
      {props.settings}
      <section className="panel col-settings col-locks" aria-labelledby="locked-title">
        <LockedItems {...props} />
      </section>
      {props.options}
      <div className="col-results" ref={resultsCol} tabIndex={-1}>
      {!result && !error && (running ? <p className="panel searching">{t('solving', lang)}</p> : <EmptyState inputs={inputs} lang={lang} />)}
      {error && (
        <p className="banner bad" role="alert">
          {error.kind === 'timeout' ? t('solveTimeout', lang) : error.kind === 'loadTimeout' ? t('solveLoadTimeout', lang) : tf('solveFailed', lang, { msg: error.message })}
        </p>
      )}
      {droppedLocks.length > 0 && (
        <p className="banner warn" role="status">
          {tf(keptDropped.current ? (droppedLocks.length === 1 ? 'droppedLocksKeptOne' : 'droppedLocksKeptMany') : (droppedLocks.length === 1 ? 'droppedLocksOne' : 'droppedLocksMany'), lang, { n: droppedLocks.length })}
        </p>
      )}
      {stale && <p className="banner warn" role="status">{t('staleResult', lang)}</p>}
      {result && <AccuracyNotes inputs={shown} data={data} lang={lang} />}
      {result && <Results result={result} inputs={shown} locked={inputs.locked} lang={lang} onChange={onChange} ignored={ignored} equippedAvgIlvl={equippedAvg}
        data={data} profile={shownProfile} before={before} gaps={gaps} />}
      </div>
    </>
  );
}
