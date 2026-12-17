import { useEffect, useId, useState } from 'react';
import { parseSimc, SimcError } from '../core/simc';
import { catalystChargesFrom } from '../core/candidates';
import { t, tf } from '../i18n';
import { findRaceFor, findSpecFor, locksAfterSimcChange } from './derive';
import type { FormProps } from './TargetsForm';

/** SimC paste box: fills spec, race, loadout (and catalyst charges in bag mode). Errors keep the pasted text. */
export function BagImport({ inputs, data, lang, onChange }: FormProps) {
  const id = useId();
  const [text, setText] = useState(inputs.simcText ?? '');
  const [error, setError] = useState<string | null>(null);
  const [notes, setNotes] = useState<string[]>([]);
  const [summary, setSummary] = useState<string | null>(null);

  useEffect(() => {
    // Follow outside changes (e.g. storage restored) but never wipe an unaccepted paste.
    if (inputs.simcText !== null && inputs.simcText !== text && !error) setText(inputs.simcText);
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
      setError(tf('simcInvalid', lang, { msg: e instanceof SimcError || e instanceof Error ? e.message : String(e) }));
      return;
    }
    const spec = findSpecFor(data, profile);
    if (!spec) { setError(tf('simcUnknownSpec', lang, { class: profile.className, spec: profile.specName })); return; }
    const race = findRaceFor(data, profile.race);
    setError(null);
    const found: string[] = [...profile.warnings];
    if (!race) found.push(tf('simcUnknownRace', lang, { race: profile.race }));
    setNotes(found);
    setSummary(tf('simcLoaded', lang, { class: spec.className, spec: spec.name, equipped: profile.equipped.length, bags: profile.bags.length }));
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
      {error && <small className="field-error" role="alert">{error}</small>}
      {!error && summary && <small className="field-hint" role="status">{summary}</small>}
      {notes.length > 0 && (
        <details className="field-hint"><summary>{t('simcWarnings', lang)}</summary><ul>{notes.map((n, i) => <li key={i}>{n}</li>)}</ul></details>
      )}
    </div>
  );
}
