import { useId } from 'react';
import { STATS, type BuffDef, type SeasonData, type Stat } from '../core/types';
import { t, tf, type Key, type Lang } from '../i18n';
import { NO_BUFF } from './state';
import { NumField, numberParser } from './NumField';
import type { FormProps } from './TargetsForm';
import { plannableLevels, snapLevel, sparksFor } from './problem';

const chargesParse = numberParser({ min: 0, integer: true });
const sparksParse = numberParser({ min: 0, integer: true });

/** Unique ilvls over all tracks; an ilvl shared by several tracks lists every track label. */
function levelOptions(data: SeasonData, lang: Lang): { ilvl: number; label: string }[] {
  const by = new Map<number, string[]>();
  const shown = plannableLevels(data);
  for (const tr of data.tracks) {
    tr.ilvls.forEach((ilvl, i) => shown.includes(ilvl) && by.set(ilvl, [...(by.get(ilvl) ?? []), `${tr.name} ${i + 1}/${tr.ilvls.length}`]));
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
        <option value={NO_BUFF}>{t('buffNone', lang)}</option>
        {buffs.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
      </select>
    </div>
  );
}

const STAT_KEY: Record<Stat, Key> = { crit: 'statCrit', haste: 'statHaste', mastery: 'statMastery', vers: 'statVers' };
/** Who brings each raid buff (spell id). */
const BUFF_FROM: Record<number, Key> = { 1126: 'buffFromDruid', 462854: 'buffFromShaman', 410089: 'buffFromAug' };

/** "+3% Versatility · Druid": what a raid buff gives and who brings it. */
export function raidBuffHint(b: BuffDef, lang: Lang): string {
  const effect = STATS.flatMap((s) => [
    ...(b.pct[s] ? [`+${b.pct[s]}% ${t(STAT_KEY[s], lang)}`] : []),
    ...(b.rating[s] ? [`+${b.rating[s]} ${t(STAT_KEY[s], lang)}`] : []),
  ]).join(', ');
  const from = BUFF_FROM[b.id];
  return from ? tf('raidBuffFrom', lang, { effect, from: t(from, lang) }) : effect;
}

/** Flask, food, weapon oil (Auto / None / one of them) and the raid buffs the group has. */
function BuffsBlock({ inputs, data, lang, onChange }: FormProps) {
  const of = (kind: BuffDef['kind']) => data.buffs.filter((b) => b.kind === kind);
  const toggle = (id: number, on: boolean) =>
    onChange({ ...inputs, raidBuffs: on ? [...inputs.raidBuffs.filter((x) => x !== id), id] : inputs.raidBuffs.filter((x) => x !== id) });
  return (
    <fieldset className="buffs" data-testid="buffs">
      <legend>{t('buffsTitle', lang)}</legend>
      <BuffSelect label={t('flask', lang)} value={inputs.lockedFlask} lang={lang} buffs={of('flask')} onPick={(v) => onChange({ ...inputs, lockedFlask: v })} />
      <BuffSelect label={t('food', lang)} value={inputs.lockedFood} lang={lang} buffs={of('food')} onPick={(v) => onChange({ ...inputs, lockedFood: v })} />
      {of('oil').length > 0 && (
        <BuffSelect label={t('weaponOil', lang)} value={inputs.lockedOil} lang={lang} buffs={of('oil')} onPick={(v) => onChange({ ...inputs, lockedOil: v })} />
      )}
      <p className="field-hint">{t('buffsHint', lang)}</p>
      {of('raid').map((b) => (
        <label key={b.id} className="check raid-buff">
          <input type="checkbox" checked={inputs.raidBuffs.includes(b.id)} onChange={(e) => toggle(b.id, e.target.checked)} />
          <span>{b.name} <span className="muted">{raidBuffHint(b, lang)}</span></span>
        </label>
      ))}
    </fieldset>
  );
}

export function OptionsForm({ inputs, data, lang, onChange }: FormProps) {
  const levelId = useId();
  const wish = inputs.mode === 'wishlist';
  const dungeonTop = Math.max(0, ...data.items.flatMap((i) => i.sources.filter((s) => s.kind === 'dungeon').map((s) => s.maxIlvl)));
  return (
    <section className="panel" aria-labelledby="options-title">
      <h2 id="options-title">{t('optionsTitle', lang)}</h2>
      <label className="check"><input type="checkbox" checked={inputs.requireSet} onChange={(e) => onChange({ ...inputs, requireSet: e.target.checked })} />{t('requireSet', lang)}</label>
      {wish && (
        <>
          <div className="field">
            <label htmlFor={levelId}>{t('levelLabel', lang)}</label>
            <select id={levelId} value={snapLevel(inputs.level, data) ?? ''} onChange={(e) => onChange({ ...inputs, level: e.target.value === '' ? null : Number(e.target.value) })}>
              <option value="">{t('levelHighest', lang)}</option>
              {levelOptions(data, lang).map((o) => <option key={o.ilvl} value={o.ilvl}>{o.label}</option>)}
            </select>
            {inputs.sources === 'noRaid'
              ? dungeonTop > 0 && <small className="field-hint">{tf('levelHintDungeons', lang, { n: dungeonTop })}</small>
              : inputs.level === null && <small className="field-hint">{t('levelHintHighest', lang)}</small>}
          </div>
          <NumField label={t('sparks', lang)} value={inputs.sparks} parse={sparksParse} error={t('errCharges', lang)}
            hint={tf('sparksHint', lang, { n: sparksFor({ ...inputs, sparks: null }, data) ?? '—' })} onValue={(v) => onChange({ ...inputs, sparks: v })} />
        </>
      )}
      {!wish && (
        <NumField label={t('catalystCharges', lang)} value={inputs.catalystCharges} parse={chargesParse} error={t('errCharges', lang)}
          hint={t('catalystHint', lang)} onValue={(v) => onChange({ ...inputs, catalystCharges: v })} />
      )}
      {inputs.column === 'withBuffs' && <BuffsBlock inputs={inputs} data={data} lang={lang} onChange={onChange} />}
    </section>
  );
}
