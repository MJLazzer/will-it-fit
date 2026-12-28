import { useEffect, useRef, useState, type CSSProperties } from 'react';
import type { SeasonData } from '../core/types';
import { loadSeason } from '../data/load';
import { t, useLang } from '../i18n';
import { DataBanner } from './DataBanner';
import { CharacterForm } from './CharacterForm';
import { LangSwitch } from './LangSwitch';
import { Community, DiscordFab } from './Community';
import { OptionsForm } from './OptionsForm';
import { TargetsForm } from './TargetsForm';
import { SolvePanel } from './SolvePanel';
import { accentVars } from './theme';
import { FieldErrorReport, useFieldErrors } from './fieldErrors';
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
  // Another shared link opened in the same tab changes only the hash; the page's own hash updates do not fire this.
  useEffect(() => {
    const follow = () => {
      const fromHash = tryDecodeInputs(window.location.hash);
      if (!fromHash) return;
      dirty.current = false;
      setInputs((prev) => ({ ...fromHash, simcText: prev.simcText }));
    };
    window.addEventListener('hashchange', follow);
    return () => window.removeEventListener('hashchange', follow);
  }, []);
  return [inputs, (patch) => { dirty.current = true; setInputs((prev) => ({ ...prev, ...patch })); }];
}

export function App() {
  const [lang, setLang] = useLang();
  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [inputs, update] = useInputs();
  const [badFields, reportField] = useFieldErrors();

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
  const classId = load.status === 'ready' ? load.data.specs.find((s) => s.id === inputs.specId)?.classId ?? null : null;

  return (
    <div className="app" data-class={classId ?? undefined} style={accentVars(classId) as CSSProperties}>
      <header className="app-header">
        <div className="brand">
          <div>
            <h1 className="wordmark" aria-label={t('appTitle', lang)}>
              <img className="wm-g" src="/logo.svg" alt="" width="40" height="40" />
              <span aria-hidden="true">{t('appTitle', lang).slice(1)}</span>
            </h1>
            <p className="subtitle">{t('appSubtitle', lang)}</p>
          </div>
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
        <FieldErrorReport.Provider value={reportField}>
          <DataBanner meta={load.data.meta} lang={lang} />
          {/* Wide screens: settings on the left, results on the right (see .layout in app.css). The page order is the reading
              order: the bar, the settings, the locked items, the options, the results. */}
          <main className="layout">
            <SolvePanel inputs={inputs} data={load.data} lang={lang} onChange={update} fieldError={badFields.size > 0} settings={
            <div className="col-settings">
              <p className="hint">{t(inputs.mode === 'wishlist' ? 'modeWishlistHint' : 'modeBagHint', lang)}</p>
              <CharacterForm inputs={inputs} data={load.data} lang={lang} onChange={update} />
              <TargetsForm inputs={inputs} data={load.data} lang={lang} onChange={update} />
            </div>
            } options={
            <div className="col-settings col-options">
              <OptionsForm inputs={inputs} data={load.data} lang={lang} onChange={update} />
            </div>
            } />
          </main>
        </FieldErrorReport.Provider>
      )}
      <Community lang={lang} />
      <DiscordFab lang={lang} />
    </div>
  );
}

