import { useEffect, useMemo, useRef, useState } from 'react';
import type { SeasonData } from '../core/types';
import { loadSeason } from '../data/load';
import { t, tf, useLang, type Lang } from '../i18n';
import { DataBanner } from './DataBanner';
import { CharacterForm } from './CharacterForm';
import { LangSwitch } from './LangSwitch';
import { OptionsForm } from './OptionsForm';
import { TargetsForm } from './TargetsForm';
import { Results } from './Results';
import { useSolve } from './useSolve';
import { equippedAvgIlvl } from './problem';
import { tryParseSimc } from './derive';
import { tryDecodeInputs, defaultInputs, encodeInputs, loadInputs, saveInputs, type Inputs } from './state';

type Load = { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; data: SeasonData };

/** URL hash wins over localStorage (shared links); a bad hash falls back to storage.
 *  simcText only ever comes from localStorage. */
function initialInputs(): Inputs {
  const stored = loadInputs();
  const hash = window.location.hash.replace(/^#/, '');
  if (!hash) return stored;
  const fromHash = tryDecodeInputs(hash);
  return fromHash ? { ...fromHash, simcText: stored.simcText } : stored;
}

/** Inputs from a shared link are not persisted (storage or hash) until the user edits something. */
export function useInputs(): [Inputs, (patch: Partial<Inputs>) => void] {
  const [inputs, setInputs] = useState<Inputs>(initialInputs);
  const dirty = useRef(false);
  useEffect(() => {
    if (!dirty.current) return;
    saveInputs(inputs);
    const enc = encodeInputs(inputs);
    const target = encodeInputs(defaultInputs()) === enc ? '' : `#${enc}`;
    if (window.location.hash !== target) history.replaceState(null, '', `${window.location.pathname}${window.location.search}${target}`);
  }, [inputs]);
  return [inputs, (patch) => { dirty.current = true; setInputs((prev) => ({ ...prev, ...patch })); }];
}

export function App() {
  const [lang, setLang] = useLang();
  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [inputs, update] = useInputs();

  useEffect(() => {
    let cancelled = false;
    setLoad({ status: 'loading' });
    loadSeason().then(
      (data) => { if (!cancelled) setLoad({ status: 'ready', data }); },
      (e: unknown) => { if (!cancelled) setLoad({ status: 'error', message: e instanceof Error ? e.message : String(e) }); },
    );
    return () => { cancelled = true; };
  }, [attempt]);

  useEffect(() => { document.documentElement.lang = lang; }, [lang]);

  return (
    <div className="app">
      <header className="app-header">
        <div>
          <h1>{t('appTitle', lang)}</h1>
          <p className="subtitle">{t('appSubtitle', lang)}</p>
        </div>
        <LangSwitch lang={lang} onChange={setLang} />
      </header>

      {load.status === 'loading' && <p className="status" role="status">{t('loading', lang)}</p>}
      {load.status === 'error' && (
        <div className="status error" role="alert">
          <strong>{t('loadError', lang)}</strong>
          <p>{t('loadErrorHint', lang)}</p>
          <ul>{load.message.split('\n').map((line, i) => <li key={i}>{line}</li>)}</ul>
          <button type="button" onClick={() => setAttempt((a) => a + 1)}>{t('retry', lang)}</button>
        </div>
      )}
      {load.status === 'ready' && (
        <>
          <DataBanner meta={load.data.meta} lang={lang} />
          <div className="tabs" role="tablist" aria-label={t('modeLabel', lang)}>
            {(['wishlist', 'bag'] as const).map((m) => (
              <button key={m} type="button" role="tab" aria-selected={inputs.mode === m} className={inputs.mode === m ? 'active' : ''} onClick={() => update({ mode: m })}>
                {t(m === 'wishlist' ? 'modeWishlist' : 'modeBag', lang)}
              </button>
            ))}
          </div>
          <main>
            <p className="hint">{t(inputs.mode === 'wishlist' ? 'modeWishlistHint' : 'modeBagHint', lang)}</p>
            <CharacterForm inputs={inputs} data={load.data} lang={lang} onChange={update} />
            <TargetsForm inputs={inputs} data={load.data} lang={lang} onChange={update} />
            <OptionsForm inputs={inputs} data={load.data} lang={lang} onChange={update} />
            <SolvePanel inputs={inputs} data={load.data} lang={lang} onChange={update} />
          </main>
        </>
      )}
    </div>
  );
}

/** Solve button, run state and the results view. */
function SolvePanel({ inputs, data, lang, onChange }: { inputs: Inputs; data: SeasonData; lang: Lang; onChange: (patch: Partial<Inputs>) => void }) {
  const { run, running, result, ignored, error, blocker } = useSolve(inputs, data);
  const equippedAvg = useMemo(() => { const p = tryParseSimc(inputs.simcText); return p ? equippedAvgIlvl(p) : null; }, [inputs.simcText]);
  return (
    <>
      <section className="panel solve-bar">
        <button type="button" className="primary" disabled={blocker !== null || running} onClick={run}
          aria-describedby={blocker ? 'solve-hint' : undefined}>
          {t('solve', lang)}
        </button>
        {blocker && <small id="solve-hint" className="field-hint">{t(blocker, lang)}</small>}
        {running && <span role="status">{t('solving', lang)}</span>}
        {error && <p className="banner bad" role="alert">{tf('solveFailed', lang, { msg: error })}</p>}
        {!result && !running && !error && !blocker && <small className="field-hint">{t('resultsPlaceholder', lang)}</small>}
      </section>
      {result && <Results result={result} inputs={inputs} lang={lang} onChange={onChange} ignored={ignored} equippedAvgIlvl={equippedAvg} />}
    </>
  );
}
