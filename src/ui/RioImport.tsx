import { useEffect, useId, useState, type FormEvent } from 'react';
import { fetchRioProfile, parseRioLink, rioPageUrl, rioRefFromSimc, rioToSimc, RioError, type RioCharacterRef } from '../core/raiderio';
import { parseSimc } from '../core/simc';
import { t, tf, type Key, type Lang } from '../i18n';
import { findRaceFor, findSpecFor, locksAfterSimcChange } from './derive';
import type { FormProps } from './TargetsForm';

const ERROR_KEY: Record<RioError['code'], Key> = { bad_input: 'rioBadInput', not_found: 'rioNotFound', no_gear: 'rioNoGear', network: 'rioNetwork' };

const shownDate = (iso: string | undefined, lang: Lang) => {
  const d = iso ? new Date(iso) : null;
  return d && !Number.isNaN(d.getTime()) ? d.toLocaleDateString(lang === 'uk' ? 'uk-UA' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '—';
};

/**
 * Loads a character from Raider.IO: its worn gear and talents become a SimC-style text in `simcText`, so the rest of the
 * page treats it like a pasted export. The field starts with the character loaded last.
 */
export function RioImport({ inputs, data, lang, onChange, fetchFn }: FormProps & { fetchFn?: typeof fetch }) {
  const id = useId();
  const loaded = rioRefFromSimc(inputs.simcText);
  const [text, setText] = useState(loaded ? rioPageUrl(loaded) : '');
  const [busy, setBusy] = useState(false);
  // Messages as functions of the language, so one already on screen follows the language switch.
  const [error, setError] = useState<{ in: (lang: Lang) => string } | null>(null);
  const [summary, setSummary] = useState<{ in: (lang: Lang) => string } | null>(null);
  const [shownRef, setShownRef] = useState<RioCharacterRef | null>(loaded);
  // The field text the shown character was loaded from, so it can be cleared along with it.
  const [loadedFrom, setLoadedFrom] = useState<string | null>(loaded ? rioPageUrl(loaded) : null);

  // Another export pasted, or the export cleared: the character is no longer the one in use, so stop showing it.
  // Text the user typed but has not loaded stays.
  const loadedKey = loaded ? rioPageUrl(loaded) : null;
  useEffect(() => {
    if (shownRef === null || loadedKey === rioPageUrl(shownRef)) return;
    setShownRef(null);
    setSummary(null);
    setLoadedFrom(null);
    if (text === loadedFrom) setText('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadedKey]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSummary(null);
    const ref = parseRioLink(text);
    if (!ref) { setError({ in: (l) => t('rioBadInput', l) }); return; }
    setBusy(true);
    try {
      const p = await fetchRioProfile(ref, fetchFn);
      const simc = rioToSimc(p, ref);
      const profile = parseSimc(simc);
      const spec = findSpecFor(data, profile);
      if (!spec) { setError({ in: (l) => tf('simcUnknownSpec', l, { class: p.class, spec: p.active_spec_name }) }); return; }
      const race = findRaceFor(data, profile.race);
      setShownRef(ref);
      setLoadedFrom(text);
      setSummary({ in: (l) => tf('rioLoaded', l, { name: p.name, class: spec.className, spec: spec.name, equipped: profile.equipped.length, date: shownDate(p.gear?.updated_at, l) })
        + (race ? '' : ' ' + tf('simcUnknownRace', l, { race: p.race })) });
      onChange({
        ...inputs,
        simcText: simc,
        locked: locksAfterSimcChange(inputs.locked, inputs.simcText, simc),
        specId: spec.id,
        raceId: race ? race.id : inputs.raceId,
        loadout: profile.talents,
      });
    } catch (err) {
      const key = err instanceof RioError ? ERROR_KEY[err.code] : 'rioNetwork';
      setError({ in: (l) => t(key, l) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="field rio-import" onSubmit={submit} aria-busy={busy}>
      <label htmlFor={id}>{t('rioLabel', lang)}</label>
      <div className="rio-row">
        <input id={id} type="text" inputMode="url" autoComplete="off" spellCheck={false} value={text} placeholder={t('rioPlaceholder', lang)}
          aria-invalid={error ? true : undefined} aria-describedby={`${id}-hint`} onChange={(e) => setText(e.target.value)} />
        <button type="submit" className="small" disabled={busy || text.trim() === ''}>{t(busy ? 'rioLoading' : 'rioLoad', lang)}</button>
      </div>
      {!error && !summary && <small id={`${id}-hint`} className="field-hint">{t('rioHint', lang)}</small>}
      {error && <small id={`${id}-hint`} className="field-error" role="alert">{error.in(lang)}</small>}
      {summary && (
        <small id={`${id}-hint`} className="field-hint" role="status">
          {summary.in(lang)}{' '}
          {shownRef && <a href={rioPageUrl(shownRef)} target="_blank" rel="noopener noreferrer">{t('rioOpen', lang)}</a>}
          <br />{t(inputs.mode === 'bag' ? 'rioNoBags' : 'rioAccuracy', lang)}
        </small>
      )}
    </form>
  );
}
