import { useEffect, useId, useMemo, useState } from 'react';
import { decodeLoadout, LoadoutError } from '../core/talents';
import { t, tf, type Key } from '../i18n';
import type { Stat } from '../core/types';
import { BagImport } from './BagImport';
import { RioImport } from './RioImport';
import { raceAfterSpecChange, racesForSpec } from './derive';
import type { FormProps } from './TargetsForm';

const STAT_KEY: Record<Stat, Key> = { crit: 'statCrit', haste: 'statHaste', mastery: 'statMastery', vers: 'statVers' };

export function CharacterForm(props: FormProps) {
  const { inputs, data, lang, onChange } = props;
  const specId = useId(), raceId = useId(), loadoutId = useId(), todId = useId();
  const raceTod = data.races.find((r) => r.id === inputs.raceId)?.timeOfDay;
  const allowedRaces = racesForSpec(data, inputs.specId);
  /** "+1% Haste" from whatever stats the data gives for that time of day. */
  const bonusText = (pct: Partial<Record<Stat, number>>) =>
    (Object.entries(pct) as [Stat, number][]).map(([s, v]) => `+${v}% ${t(STAT_KEY[s], lang)}`).join(', ');
  const [loadoutText, setLoadoutText] = useState(inputs.loadout ?? '');

  // Follow outside changes (SimC paste, restored state); typed-but-invalid text is not in inputs, so it survives.
  useEffect(() => {
    if (inputs.loadout !== null && inputs.loadout !== loadoutText.trim()) setLoadoutText(inputs.loadout);
    if (inputs.loadout === null && loadoutText.trim() !== '' && check(loadoutText).error === null) setLoadoutText('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inputs.loadout]);

  // Specs present in the data, grouped by class (nothing assumes a fixed list).
  const classes = new Map<string, typeof data.specs>();
  for (const s of data.specs) classes.set(s.className, [...(classes.get(s.className) ?? []), s]);

  /** Validity of a loadout string against the chosen spec, or against its own header spec when none is chosen. */
  function check(raw: string): { error: string | null; note: string | null; headerSpec: number | null } {
    const s = raw.trim();
    const none = { error: null, note: null, headerSpec: null };
    if (s === '') return none;
    try {
      const head = decodeLoadout(s, [], data.talentMaxRanks).specId;
      const spec = data.specs.find((x) => x.id === (inputs.specId ?? head));
      if (!spec) return { ...none, error: tf('loadoutInvalid', lang, { msg: t('loadoutUnknownSpec', lang) }) };
      // Another class: its bits follow another tree, so the string is kept but its talents are not counted.
      if (data.specs.find((x) => x.id === head)?.classId !== spec.classId) return { error: null, note: t('loadoutOtherClass', lang), headerSpec: head };
      decodeLoadout(s, data.talentNodeOrder[spec.classId] ?? [], data.talentMaxRanks);
      return { error: null, note: head !== spec.id ? t('loadoutOtherSpec', lang) : null, headerSpec: head };
    } catch (e) {
      return { ...none, error: tf('loadoutInvalid', lang, { msg: e instanceof LoadoutError ? e.message : String(e) }) };
    }
  }
  const { error: loadoutError, note: loadoutNote } = useMemo(() => check(loadoutText),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [loadoutText, inputs.specId, data, lang]);

  const setLoadout = (raw: string) => {
    setLoadoutText(raw);
    const s = raw.trim();
    if (s === '') { onChange({ ...inputs, loadout: null }); return; }
    const r = check(raw);
    if (r.error) return;
    const spec = inputs.specId ?? r.headerSpec;
    onChange({ ...inputs, loadout: s, specId: spec, raceId: spec === inputs.specId ? inputs.raceId : raceAfterSpecChange(data, spec, inputs.raceId) });
  };

  // Talents and SimC are optional in wishlist mode: folded away until needed (bag mode needs SimC, so it opens).
  const [moreOpen, setMoreOpen] = useState(inputs.mode === 'bag' || !!inputs.simcText || !!inputs.loadout);
  useEffect(() => { if (inputs.mode === 'bag') setMoreOpen(true); }, [inputs.mode]);

  return (
    <section className="panel" aria-labelledby="character-title">
      <h2 id="character-title">{t('characterTitle', lang)}</h2>
      <RioImport {...props} />
      <div className="field-pair">
      <div className="field">
        <label htmlFor={specId}>{t('spec', lang)}</label>
        <select id={specId} value={inputs.specId ?? ''} onChange={(e) => {
          const next = e.target.value === '' ? null : Number(e.target.value);
          onChange({ ...inputs, specId: next, raceId: raceAfterSpecChange(data, next, inputs.raceId) });
        }}>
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
          {/* Only races the class can be; a race set by an import or a link stays listed even if the table disagrees. */}
          {data.races.filter((r) => r.id === inputs.raceId || allowedRaces.includes(r)).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
        </select>
      </div>
      </div>
      <small className="field-hint pair-hint">{t('notSupportedYet', lang)}</small>
      {raceTod && (
        <div className="field">
          <label htmlFor={todId}>{t('timeOfDay', lang)}</label>
          <select id={todId} value={inputs.timeOfDay} onChange={(e) => onChange({ ...inputs, timeOfDay: e.target.value === 'day' ? 'day' : 'night' })}>
            {(['night', 'day'] as const).map((tod) => (
              <option key={tod} value={tod}>{tf(tod === 'night' ? 'timeOfDayNight' : 'timeOfDayDay', lang, { bonus: bonusText(raceTod[tod]) })}</option>
            ))}
          </select>
          <small className="field-hint">{t('timeOfDayHint', lang)}</small>
        </div>
      )}
      <details className="more" open={moreOpen} onToggle={(e) => setMoreOpen(e.currentTarget.open)}>
      <summary>{t(inputs.mode === 'bag' ? 'moreSummaryBag' : 'moreSummary', lang)}</summary>
      <div className="field">
        <label htmlFor={loadoutId}>{t('loadout', lang)}</label>
        <input id={loadoutId} type="text" autoComplete="off" spellCheck={false} value={loadoutText} aria-invalid={loadoutError ? true : undefined}
          onChange={(e) => setLoadout(e.target.value)} />
        {!loadoutError && <small className="field-hint">{t('loadoutHint', lang)}</small>}
        {loadoutNote && <small className="field-hint" role="status">{loadoutNote}</small>}
        {loadoutError && <small className="field-error" role="alert">{loadoutError}</small>}
      </div>
      <BagImport {...props} />
      </details>
    </section>
  );
}
