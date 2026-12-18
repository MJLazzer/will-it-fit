import { useId } from 'react';
import type { BuffDef, SeasonData } from '../core/types';
import { t, tf, type Lang } from '../i18n';
import { NumField, numberParser } from './NumField';
import type { FormProps } from './TargetsForm';
import { snapLevel, sparksFor } from './problem';

const chargesParse = numberParser({ min: 0, integer: true });
const sparksParse = numberParser({ min: 0, integer: true });

/** Unique ilvls over all tracks; an ilvl shared by several tracks lists every track label. */
function levelOptions(data: SeasonData, lang: Lang): { ilvl: number; label: string }[] {
  const by = new Map<number, string[]>();
  for (const tr of data.tracks) {
    tr.ilvls.forEach((ilvl, i) => by.set(ilvl, [...(by.get(ilvl) ?? []), `${tr.name} ${i + 1}/${tr.ilvls.length}`]));
  }
  return [...by].sort((a, b) => a[0] - b[0]).map(([ilvl, names]) => ({ ilvl, label: tf('levelOption', lang, { label: names.join(' / '), ilvl }) }));
}

function BuffSelect({ label, value, buffs, lang, onPick }: { label: string; value: number | null; buffs: BuffDef[]; lang: Lang; onPick: (v: number | null) => void }) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <select id={id} value={value ?? ''} onChange={(e) => onPick(e.target.value === '' ? null : Number(e.target.value))}>
        <option value="">{t('buffAuto', lang)}</option>
        {buffs.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
      </select>
    </div>
  );
}

export function OptionsForm({ inputs, data, lang, onChange }: FormProps) {
  const levelId = useId();
  const wish = inputs.mode === 'wishlist';
  return (
    <section className="panel" aria-labelledby="options-title">
      <h2 id="options-title">{t('optionsTitle', lang)}</h2>
      <label className="check"><input type="checkbox" checked={inputs.requireSet} onChange={(e) => onChange({ ...inputs, requireSet: e.target.checked })} />{t('requireSet', lang)}</label>
      {wish && (
        <>
          <div className="field">
            <span className="field-label">{t('sourcesLabel', lang)}</span>
            <div className="column-toggle" role="group" aria-label={t('sourcesLabel', lang)}>
              {(['all', 'noRaid'] as const).map((v) => (
                <button key={v} type="button" className={inputs.sources === v ? 'active' : ''} aria-pressed={inputs.sources === v}
                  onClick={() => onChange({ ...inputs, sources: v })}>
                  {t(v === 'all' ? 'sourcesAll' : 'sourcesNoRaid', lang)}
                </button>
              ))}
            </div>
            <small className="field-hint">{t('sourcesHint', lang)}</small>
          </div>
          <div className="field">
            <label htmlFor={levelId}>{t('levelLabel', lang)}</label>
            <select id={levelId} value={snapLevel(inputs.level, data) ?? ''} onChange={(e) => onChange({ ...inputs, level: e.target.value === '' ? null : Number(e.target.value) })}>
              <option value="">{t('levelHighest', lang)}</option>
              {levelOptions(data, lang).map((o) => <option key={o.ilvl} value={o.ilvl}>{o.label}</option>)}
            </select>
          </div>
          <NumField label={t('sparks', lang)} value={inputs.sparks} parse={sparksParse} error={t('errCharges', lang)}
            hint={tf('sparksHint', lang, { n: sparksFor({ ...inputs, sparks: null }, data) ?? '—' })} onValue={(v) => onChange({ ...inputs, sparks: v })} />
        </>
      )}
      {!wish && (
        <NumField label={t('catalystCharges', lang)} value={inputs.catalystCharges} parse={chargesParse} error={t('errCharges', lang)}
          hint={t('catalystHint', lang)} onValue={(v) => onChange({ ...inputs, catalystCharges: v })} />
      )}
      {inputs.column === 'withBuffs' && (
        <>
          <BuffSelect label={t('flask', lang)} value={inputs.lockedFlask} lang={lang} buffs={data.buffs.filter((b) => b.kind === 'flask')} onPick={(v) => onChange({ ...inputs, lockedFlask: v })} />
          <BuffSelect label={t('food', lang)} value={inputs.lockedFood} lang={lang} buffs={data.buffs.filter((b) => b.kind === 'food')} onPick={(v) => onChange({ ...inputs, lockedFood: v })} />
        </>
      )}
    </section>
  );
}
