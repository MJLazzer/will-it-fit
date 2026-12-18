import { useId, useMemo, useState } from 'react';
import { t, tf, type Key, type Lang } from '../i18n';
import { tryParseSimc } from './derive';
import type { SeasonData, Stat } from '../core/types';
import { lockItemKey } from '../solver/locks';
import { ItemIcon } from './ItemIcon';
import { addLock, pickerCandidates, pickerOptions, PICKER_SLOTS, variantControls, variantLock, type PickerOption, type PickerSlot } from './picker';
import { POS_KEY, STAT_KEY } from './Results';
import type { Inputs } from './state';
import { qualityText } from './theme';

const SLOT_KEY: Record<PickerSlot, Key> = {
  head: POS_KEY.head, neck: POS_KEY.neck, shoulder: POS_KEY.shoulder, back: POS_KEY.back, chest: POS_KEY.chest, wrist: POS_KEY.wrist,
  hands: POS_KEY.hands, waist: POS_KEY.waist, legs: POS_KEY.legs, feet: POS_KEY.feet, finger: 'slotFinger', trinket: 'slotTrinket',
  main_hand: POS_KEY.main_hand, off_hand: POS_KEY.off_hand,
};
const pairValue = (p: [Stat, Stat]) => `${p[0]}-${p[1]}`;

interface Props { inputs: Inputs; data: SeasonData; lang: Lang; onChange: (patch: Partial<Inputs>) => void; }

/** "+ Add item": pick any item for a slot before searching; it is locked as the item (the solver picks the variant). */
export function ItemPicker({ inputs, data, lang, onChange }: Props) {
  const ids = useId();
  const [open, setOpen] = useState(false);
  const [slot, setSlot] = useState<PickerSlot>('trinket');
  const [query, setQuery] = useState('');
  const [chosen, setChosen] = useState<PickerOption | null>(null);
  const [pair, setPair] = useState<[Stat, Stat] | null>(null);
  const [cat, setCat] = useState<boolean | null>(null);
  const [clearedOffHand, setClearedOffHand] = useState(false);
  const spec = data.specs.find((s) => s.id === inputs.specId) ?? null;
  const profile = useMemo(() => tryParseSimc(inputs.simcText), [inputs.simcText]);
  const cands = useMemo(() => pickerCandidates(inputs, data, profile), [inputs.mode, inputs.specId, inputs.level, inputs.countVault, data, profile]); // eslint-disable-line react-hooks/exhaustive-deps
  const options = useMemo(() => (spec ? pickerOptions(cands, spec, slot, query) : []), [cands, spec, slot, query]);

  const choose = (o: PickerOption) => {
    const r = addLock(inputs.locked, slot, variantLock(o.key, null, null), o.twoHand, spec?.weapons.titansGrip ?? false);
    setChosen(o); setPair(null); setCat(null); setClearedOffHand(r.clearedOffHand);
    onChange({ locked: r.locked });
  };
  // The chosen item's position (it may have been removed or replaced since).
  const chosenPos = chosen ? (Object.keys(inputs.locked) as (keyof Inputs['locked'])[]).find((p) => lockItemKey(inputs.locked[p]!) === chosen.key) : undefined;
  const rewrite = (p: [Stat, Stat] | null, c: boolean | null) => {
    if (!chosen || !chosenPos) return;
    setPair(p); setCat(c);
    onChange({ locked: { ...inputs.locked, [chosenPos]: variantLock(chosen.key, p, c) } });
  };
  const controls = chosen ? variantControls(chosen, inputs.mode, pair) : { stats: false, catalyst: false };
  const showStats = controls.stats;

  return (
    <div className="picker">
      <button type="button" className="small" disabled={!spec} aria-expanded={open} onClick={() => setOpen(!open)}>{t('pickerAdd', lang)}</button>
      {!spec && <> <span className="muted">{t('pickerNeedSpec', lang)}</span></>}
      {open && spec && (
        <div className="picker-panel">
          <div className="picker-controls">
            <label htmlFor={`${ids}-slot`}>{t('pickerSlot', lang)}</label>
            <select id={`${ids}-slot`} value={slot} onChange={(e) => setSlot(e.target.value as PickerSlot)}>
              {PICKER_SLOTS.map((s) => <option key={s} value={s}>{t(SLOT_KEY[s], lang)}</option>)}
            </select>
            <label htmlFor={`${ids}-q`}>{t('pickerSearch', lang)}</label>
            <input id={`${ids}-q`} type="search" value={query} onChange={(e) => setQuery(e.target.value)} />
            <button type="button" className="small" onClick={() => setOpen(false)}>{t('pickerClose', lang)}</button>
          </div>
          {options.length === 0 ? <p className="muted">{t('pickerNone', lang)}</p> : (
            <ul className="picker-list">
              {options.map((o) => (
                <li key={o.key}>
                  <ItemIcon icon={o.icon} quality={o.quality} />
                  <span className="picker-name" style={{ color: qualityText(o.quality) }}>{o.name}</span>
                  <span className="muted picker-meta">{o.source} · {o.ilvl}</span>
                  <button type="button" className="small" aria-label={tf('pickerChooseAria', lang, { name: o.name })} onClick={() => choose(o)}>
                    {t('pickerChoose', lang)}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {clearedOffHand && <p className="banner warn" role="status">{t('pickerOffHandCleared', lang)}</p>}
      {chosen && chosenPos && (controls.stats || controls.catalyst) && (
        <div className="picker-variant">
          <span style={{ color: qualityText(chosen.quality) }}>{chosen.name}</span>
          {showStats && <>
            <label htmlFor={`${ids}-pair`}>{t('pickerStats', lang)}</label>
            <select id={`${ids}-pair`} value={pair ? pairValue(pair) : ''}
              onChange={(e) => { const p = chosen.pairs.find((x) => pairValue(x) === e.target.value) ?? null; rewrite(p, p ? cat : null); }}>
              <option value="">{t('pickerSiteChooses', lang)}</option>
              {chosen.pairs.map((p) => <option key={pairValue(p)} value={pairValue(p)}>{t(STAT_KEY[p[0]], lang)} / {t(STAT_KEY[p[1]], lang)}</option>)}
            </select>
          </>}
          {controls.catalyst && <>
            <label htmlFor={`${ids}-cat`}>{t('pickerCatalyst', lang)}</label>
            <select id={`${ids}-cat`} value={cat === null ? '' : cat ? 'yes' : 'no'}
              onChange={(e) => rewrite(pair, e.target.value === '' ? null : e.target.value === 'yes')}>
              <option value="">{t('pickerSiteChooses', lang)}</option>
              <option value="yes">{t('pickerYes', lang)}</option>
              <option value="no">{t('pickerNo', lang)}</option>
            </select>
          </>}
        </div>
      )}
    </div>
  );
}
