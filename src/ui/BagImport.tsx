import { useContext, useEffect, useId, useState } from 'react';
import { parseSimc, SimcError } from '../core/simc';
import { catalystChargesFrom } from '../core/candidates';
import { t, tf, type Lang } from '../i18n';
import { FieldErrorReport } from './fieldErrors';
import { findRaceFor, findSpecFor, locksAfterSimcChange } from './derive';
import type { FormProps } from './TargetsForm';

/** A message as a function of the language, so one already on screen follows the language switch. */
type Msg = { in: (lang: Lang) => string };

/** SimC paste box: fills spec, race, loadout (and catalyst charges in bag mode). Errors keep the pasted text. */
export function BagImport({ inputs, data, lang, onChange }: FormProps) {
  const id = useId();
  const [text, setText] = useState(inputs.simcText ?? '');
  const [error, setError] = useState<Msg | null>(null);
  const [notes, setNotes] = useState<Msg[]>([]);
  const [summary, setSummary] = useState<Msg | null>(null);
  // The inputs still hold the export before the refused one: Find gear waits instead of searching with it.
  const report = useContext(FieldErrorReport);
  useEffect(() => { report(id, error !== null); }, [report, id, error]);
  useEffect(() => () => report(id, false), [report, id]);

  useEffect(() => {
    // Follow outside changes (storage restored, a character loaded from Raider.IO, which also replaces a refused paste).
    if (inputs.simcText !== null && inputs.simcText !== text) { setText(inputs.simcText); setError(null); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inputs.simcText]);

  const apply = (value: string) => {
    setText(value);
    setNotes([]);
    setSummary(null);
    if (value.trim() === '') {
      setError(null);
      onChange({ ...inputs, simcText: null, locked: locksAfterSimcChange(inputs.locked, inputs.simcText, null) });
      return;
    }
    let profile;
    try { profile = parseSimc(value); } catch (e) {
      setError({ in: (l) => (e instanceof SimcError ? t('simcNoClass', l) : tf('simcInvalid', l, { msg: e instanceof Error ? e.message : String(e) })) });
      return;
    }
    const spec = findSpecFor(data, profile);
    if (!spec) { setError({ in: (l) => tf('simcUnknownSpec', l, { class: profile.className, spec: profile.specName }) }); return; }
    if (profile.equipped.length + profile.bags.length === 0) { setError({ in: (l) => t('simcNoItems', l) }); return; }
    const race = findRaceFor(data, profile.race);
    setError(null);
    const found: Msg[] = profile.warnings.map((w) => ({ in: () => w }));
    if (!race) found.push({ in: (l) => tf('simcUnknownRace', l, { race: profile.race }) });
    setNotes(found);
    setSummary({ in: (l) => tf('simcLoaded', l, { class: spec.className, spec: spec.name, equipped: profile.equipped.length, bags: profile.bags.length }) });
    onChange({
      ...inputs,
      simcText: value,
      locked: locksAfterSimcChange(inputs.locked, inputs.simcText, value),
      specId: spec.id,
      raceId: race ? race.id : inputs.raceId,
      loadout: profile.talents,
      catalystCharges: inputs.mode === 'bag' ? catalystChargesFrom(profile, data) : inputs.catalystCharges,
    });
  };

  return (
    <div className="field">
      <label htmlFor={id}>{t('simcLabel', lang)}</label>
      <textarea id={id} rows={5} spellCheck={false} value={text} aria-invalid={error ? true : undefined}
        aria-describedby={`${id}-hint`} onChange={(e) => apply(e.target.value)} />
      <small id={`${id}-hint`} className="field-hint">{t('simcHint', lang)}</small>
      {text !== '' && <button type="button" className="small" onClick={() => { setError(null); apply(''); }}>{t('simcClear', lang)}</button>}
      {error && <small className="field-error" role="alert">{error.in(lang)}</small>}
      {!error && summary && <small className="field-hint" role="status">{summary.in(lang)}</small>}
      {notes.length > 0 && (
        <details className="field-hint"><summary>{t('simcWarnings', lang)}</summary><ul>{notes.map((n, i) => <li key={i}>{n.in(lang)}</li>)}</ul></details>
      )}
    </div>
  );
}
