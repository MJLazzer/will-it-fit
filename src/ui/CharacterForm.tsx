import { useId, useState } from 'react';
import { decodeLoadout, LoadoutError } from '../core/talents';
import { t, tf } from '../i18n';
import { BagImport } from './BagImport';
import type { FormProps } from './TargetsForm';

export function CharacterForm(props: FormProps) {
  const { inputs, data, lang, onChange } = props;
  const specId = useId(), raceId = useId(), loadoutId = useId();
  const [loadoutText, setLoadoutText] = useState(inputs.loadout ?? '');
  const [loadoutError, setLoadoutError] = useState<string | null>(null);
  const [loadoutNote, setLoadoutNote] = useState<string | null>(null);

  // Specs present in the data, grouped by class (nothing assumes a fixed list).
  const classes = new Map<string, typeof data.specs>();
  for (const s of data.specs) classes.set(s.className, [...(classes.get(s.className) ?? []), s]);

  const setLoadout = (raw: string) => {
    setLoadoutText(raw);
    setLoadoutNote(null);
    const s = raw.trim();
    if (s === '') { setLoadoutError(null); onChange({ ...inputs, loadout: null }); return; }
    const spec = data.specs.find((x) => x.id === inputs.specId);
    const order = spec ? data.talentNodeOrder[spec.classId] : undefined;
    if (spec && order) {
      try {
        const decoded = decodeLoadout(s, order, data.talentMaxRanks);
        if (decoded.specId !== spec.id) setLoadoutNote(t('loadoutOtherSpec', lang));
      } catch (e) {
        setLoadoutError(tf('loadoutInvalid', lang, { msg: e instanceof LoadoutError ? e.message : String(e) }));
        return;
      }
    }
    setLoadoutError(null);
    onChange({ ...inputs, loadout: s });
  };

  return (
    <section className="panel" aria-labelledby="character-title">
      <h2 id="character-title">{t('characterTitle', lang)}</h2>
      <div className="field">
        <label htmlFor={specId}>{t('spec', lang)}</label>
        <select id={specId} value={inputs.specId ?? ''} onChange={(e) => onChange({ ...inputs, specId: e.target.value === '' ? null : Number(e.target.value) })}>
          <option value="">{t('specChoose', lang)}</option>
          {[...classes].map(([cls, specs]) => (
            <optgroup key={cls} label={cls}>{specs.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</optgroup>
          ))}
        </select>
      </div>
      <div className="field">
        <label htmlFor={raceId}>{t('race', lang)}</label>
        <select id={raceId} value={inputs.raceId ?? ''} onChange={(e) => onChange({ ...inputs, raceId: e.target.value === '' ? null : e.target.value })}>
          <option value="">{t('raceChoose', lang)}</option>
          {data.races.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
        </select>
      </div>
      <div className="field">
        <label htmlFor={loadoutId}>{t('loadout', lang)}</label>
        <input id={loadoutId} type="text" autoComplete="off" spellCheck={false} value={loadoutText} aria-invalid={loadoutError ? true : undefined}
          onChange={(e) => setLoadout(e.target.value)} />
        {!loadoutError && <small className="field-hint">{t('loadoutHint', lang)}</small>}
        {loadoutNote && <small className="field-hint" role="status">{loadoutNote}</small>}
        {loadoutError && <small className="field-error" role="alert">{loadoutError}</small>}
      </div>
      <h3>{t(inputs.mode === 'bag' ? 'simcTitleBag' : 'simcTitleOptional', lang)}</h3>
      <BagImport {...props} />
    </section>
  );
}
