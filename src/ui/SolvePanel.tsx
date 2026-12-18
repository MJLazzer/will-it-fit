import { useEffect, useMemo, useRef } from 'react';
import { useStickyTop } from './useStickyTop';
import type { SeasonData } from '../core/types';
import { t, tf, type Lang } from '../i18n';
import { currentPercents, tryParseSimc } from './derive';
import { ItemPicker } from './ItemPicker';
import { ControlBar } from './ControlBar';
import { equippedAvgIlvl, sameInputs } from './problem';
import { Results } from './Results';
import { AccuracyNotes } from './AccuracyNotes';
import { createSolverWorker, useSolve, type WorkerLike } from './useSolve';
import type { Inputs } from './state';

interface Props {
  inputs: Inputs; data: SeasonData; lang: Lang;
  onChange: (patch: Partial<Inputs>) => void;
  createWorker?: () => WorkerLike;
}

/** How to lock an item, and the picker for one. The locked items themselves show as chips in the control bar. */
function LockedItems({ inputs, data, lang, onChange }: Props) {
  return (
    <div className="locked-items">
      <h3 id="locked-title">{t('lockedTitle', lang)}</h3>
      <p className="hint">{t('lockedHint', lang)}</p>
      <ItemPicker inputs={inputs} data={data} lang={lang} onChange={onChange} />
    </div>
  );
}

/** Solve button, run state, locks and the results view. */
export function SolvePanel(props: Props) {
  const { inputs, data, lang, onChange, createWorker = createSolverWorker } = props;
  const { run, running, result, resultInputs, ignored, droppedLocks, error, blocker } = useSolve(inputs, data, createWorker);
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

  const start = () => {
    const dropped = run();
    if (dropped.length) {
      const locked = { ...inputs.locked };
      for (const pos of dropped) delete locked[pos];
      onChange({ locked });
    }
  };

  // Locks and the bar's switches (mode, buffs, sources) are flipped to see the new set: once a result is shown,
  // search again at once. Other edits still wait for the button, so typing a number does not start a search per key.
  const barKey = (i: Inputs) => JSON.stringify([i.locked, i.mode, i.column, i.sources]);
  const liveKey = barKey(inputs);
  const resultKey = resultInputs ? barKey(resultInputs) : null;
  useEffect(() => {
    if (result !== null && !running && error === null && blocker === null && resultKey !== null && liveKey !== resultKey) start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveKey, running]);

  return (
    <>
      <ControlBar inputs={inputs} data={data} lang={lang} onChange={onChange} onSolve={start} running={running} blocker={blocker} barRef={bar} />
      <section className="panel col-settings col-locks">
        <LockedItems {...props} />
      </section>
      <div className="col-results" ref={resultsCol}>
      {!result && !running && !error && !blocker && <p className="panel field-hint results-placeholder">{t('resultsPlaceholder', lang)}</p>}
      {error && (
        <p className="banner bad" role="alert">
          {error.kind === 'timeout' ? t('solveTimeout', lang) : error.kind === 'loadTimeout' ? t('solveLoadTimeout', lang) : tf('solveFailed', lang, { msg: error.message })}
        </p>
      )}
      {droppedLocks.length > 0 && (
        <p className="banner warn" role="status">
          {tf(droppedLocks.length === 1 ? 'droppedLocksOne' : 'droppedLocksMany', lang, { n: droppedLocks.length })}
        </p>
      )}
      {stale && <p className="banner warn" role="status">{t('staleResult', lang)}</p>}
      {result && <AccuracyNotes inputs={shown} data={data} lang={lang} />}
      {result && <Results result={result} inputs={shown} locked={inputs.locked} lang={lang} onChange={onChange} ignored={ignored} equippedAvgIlvl={equippedAvg}
        data={data} profile={shownProfile} before={before} />}
      </div>
    </>
  );
}
