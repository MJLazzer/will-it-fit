import { useEffect, useMemo, useRef, useState } from 'react';
import { useStickyTop } from './useStickyTop';
import type { Position, SeasonData } from '../core/types';
import { POSITIONS } from '../solver/model';
import { t, tf, type Lang } from '../i18n';
import { currentPercents, tryParseSimc } from './derive';
import { ItemPicker } from './ItemPicker';
import { equippedAvgIlvl, lockLabel, sameInputs } from './problem';
import { POS_KEY, Results } from './Results';
import { AccuracyNotes } from './AccuracyNotes';
import { createSolverWorker, useSolve, type WorkerLike } from './useSolve';
import type { Inputs } from './state';
import { ItemIcon } from './ItemIcon';
import { qualityText } from './theme';

interface Props {
  inputs: Inputs; data: SeasonData; lang: Lang;
  onChange: (patch: Partial<Inputs>) => void;
  createWorker?: () => WorkerLike;
}

/** Locked items, always visible while any lock exists (also when no result is shown, e.g. after "no valid set"). */
function LockedItems({ inputs, data, lang, onChange }: Props) {
  const profile = useMemo(() => tryParseSimc(inputs.simcText), [inputs.simcText]);
  const locked = POSITIONS.filter((p) => inputs.locked[p] !== undefined);
  const remove = (pos: Position) => { const { [pos]: _drop, ...rest } = inputs.locked; onChange({ locked: rest }); };
  return (
    <div className="locked-items">
      <h3 id="locked-title">{t('lockedTitle', lang)}</h3>
      <p className="hint">{t('lockedHint', lang)}</p>
      {locked.length > 0 && <ul aria-labelledby="locked-title">
        {locked.map((pos) => {
          const { name, catalyzed, icon, quality, anyVariant } = lockLabel(inputs.locked[pos]!, data, profile);
          const slot = t(POS_KEY[pos], lang);
          return (
            <li key={pos}>
              <span className="muted">{slot}:</span> <ItemIcon icon={icon} quality={quality} /><span style={{ color: qualityText(quality) }}>{name}</span>
              {catalyzed && <> <span className="badge">{t('catalystBadge', lang)}</span></>}
              {anyVariant && <> <span className="muted">({t('anyVariant', lang)})</span></>}{' '}
              <button type="button" className="small" aria-label={tf('removeLockAria', lang, { slot })} onClick={() => remove(pos)}>
                {t('unlock', lang)}
              </button>
            </li>
          );
        })}
      </ul>}
      <ItemPicker inputs={inputs} data={data} lang={lang} onChange={onChange} />
      {locked.length > 0 && <button type="button" className="small" onClick={() => onChange({ locked: {} })}>{t('clearLocks', lang)}</button>}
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
  useStickyTop(resultsCol);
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

  // On a narrow screen the button scrolls away with the results column: float a copy at the bottom while it is hidden.
  const bar = useRef<HTMLElement>(null);
  const [barSeen, setBarSeen] = useState(true);
  useEffect(() => {
    if (!bar.current || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver((entries) => setBarSeen(entries[entries.length - 1]?.isIntersecting ?? true));
    io.observe(bar.current);
    return () => io.disconnect();
  }, []);

  // Locking or unlocking an item is asked for to see the new set: once a result is shown, search again at once.
  // Other edits still wait for the button, so typing a number does not start a search on every key.
  const locksKey = JSON.stringify(inputs.locked);
  const resultLocksKey = resultInputs ? JSON.stringify(resultInputs.locked) : null;
  useEffect(() => {
    if (result !== null && !running && error === null && blocker === null && resultLocksKey !== null && locksKey !== resultLocksKey) start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [locksKey, running]);

  return (
    <>
      <section className="panel col-settings col-locks">
        <LockedItems {...props} />
      </section>
      <div className="col-results" ref={resultsCol}>
      <section className="panel solve-bar" ref={bar}>
        <div className="solve-row">
          <button type="button" className="primary" disabled={blocker !== null || running} onClick={start}
            aria-describedby={blocker ? 'solve-hint' : undefined}>
            {t('solve', lang)}
          </button>
          {blocker && <small id="solve-hint" className="field-hint">{t(blocker, lang)}</small>}
          {running && <span role="status">{t('solving', lang)}</span>}
          {!result && !running && !error && !blocker && <small className="field-hint">{t('resultsPlaceholder', lang)}</small>}
        </div>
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
      </section>
      {!barSeen && (
        <div className="solve-float">
          <button type="button" className="primary" disabled={blocker !== null || running} onClick={start}>{t('solve', lang)}</button>
          {running && <span>{t('solving', lang)}</span>}
        </div>
      )}
      {stale && <p className="banner warn" role="status">{t('staleResult', lang)}</p>}
      {result && <AccuracyNotes inputs={shown} data={data} lang={lang} />}
      {result && <Results result={result} inputs={shown} locked={inputs.locked} lang={lang} onChange={onChange} ignored={ignored} equippedAvgIlvl={equippedAvg}
        data={data} profile={shownProfile} before={before} />}
      </div>
    </>
  );
}
