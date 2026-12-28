import { useEffect, useMemo, useRef, type Ref } from 'react';
import type { Position, SeasonData } from '../core/types';
import { POSITIONS } from '../solver/model';
import { t, tf, type Key, type Lang } from '../i18n';
import { tryParseSimc } from './derive';
import { lockLabel } from './problem';
import { POS_KEY } from './Results';
import { ItemIcon } from './ItemIcon';
import { qualityText } from './theme';
import type { Inputs } from './state';

interface Props {
  inputs: Inputs; data: SeasonData; lang: Lang;
  onChange: (patch: Partial<Inputs>) => void;
  onSolve: () => void;
  running: boolean;
  blocker: Key | null;
  barRef?: Ref<HTMLElement>;
}

/** A two- or three-way switch: one pressed button per value. */
function Switch<V extends string>({ label, hint, value, options, onPick }:
  { label: string; hint?: string; value: V; options: { v: V; text: string }[]; onPick: (v: V) => void }) {
  return (
    <div className="bar-switch">
      <div className="column-toggle" role="group" aria-label={label}>
        {options.map(({ v, text }) => (
          <button key={v} type="button" className={value === v ? 'active' : ''} aria-pressed={value === v} onClick={() => onPick(v)}>{text}</button>
        ))}
      </div>
      {hint && <span className="help" title={hint} aria-label={hint} role="img" tabIndex={0}>?</span>}
    </div>
  );
}

/**
 * The sticky bar: what is clicked most (mode, buffs, sources), Find gear, and every locked item as a chip.
 * SolvePanel searches again when one of these switches changes after a result is shown.
 */
export function ControlBar({ inputs, data, lang, onChange, onSolve, running, blocker, barRef }: Props) {
  const profile = useMemo(() => tryParseSimc(inputs.simcText), [inputs.simcText]);
  const locked = POSITIONS.filter((p) => inputs.locked[p] !== undefined);
  const remove = (pos: Position) => { const { [pos]: _drop, ...rest } = inputs.locked; onChange({ locked: rest }); };
  // On phones the switches scroll away and Find gear stays (app.css): the bar's `top` needs their height.
  const switches = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = switches.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => el.closest<HTMLElement>('.control-bar')?.style.setProperty('--switches-h', `${el.offsetHeight}px`));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <section ref={barRef} className="panel control-bar" aria-label={t('controlBarLabel', lang)}>
      <div className="bar-row">
        <div className="switches" ref={switches}>
          <Switch label={t('modeLabel', lang)} value={inputs.mode} onPick={(mode) => onChange({ mode })}
            options={[{ v: 'wishlist', text: t('modeWishlist', lang) }, { v: 'bag', text: t('modeBag', lang) }]} />
          <Switch label={t('column', lang)} hint={t('columnHint', lang)} value={inputs.column} onPick={(column) => onChange({ column })}
            options={[{ v: 'noBuffs', text: t('colNoBuffs', lang) }, { v: 'withBuffs', text: t('colWithBuffs', lang) }]} />
          {inputs.mode === 'wishlist' && (
            <Switch label={t('sourcesLabel', lang)} hint={t('sourcesHint', lang)} value={inputs.sources} onPick={(sources) => onChange({ sources })}
              options={[{ v: 'noRaid', text: t('sourcesNoRaid', lang) }, { v: 'all', text: t('sourcesAll', lang) }]} />
          )}
        </div>
        <div className="bar-solve">
          <button type="button" className="primary" disabled={blocker !== null || running} onClick={onSolve}
            aria-describedby={blocker ? 'solve-hint' : undefined}>
            {t(running ? 'solvingShort' : 'solve', lang)}
          </button>
          {blocker && <small id="solve-hint" className="field-hint">{t(blocker, lang)}</small>}
        </div>
      </div>
      {locked.length > 0 && (
        <div className="lock-chips">
          <span className="muted">{t('lockedChipsLabel', lang)}:</span>
          {locked.map((pos) => {
            const { name, catalyzed, icon, quality, anyVariant } = lockLabel(inputs.locked[pos]!, data, profile);
            const slot = t(POS_KEY[pos], lang);
            return (
              <span key={pos} className="chip" title={slot}>
                <ItemIcon icon={icon} quality={quality} />
                <span style={{ color: qualityText(quality) }}>{name}</span>
                {catalyzed && <span className="badge">{t('catalystBadge', lang)}</span>}
                {anyVariant && <span className="muted">({t('anyVariant', lang)})</span>}
                <button type="button" className="chip-x" aria-label={tf('removeLockAria', lang, { slot })} onClick={() => remove(pos)}>×</button>
              </span>
            );
          })}
          <button type="button" className="small" onClick={() => onChange({ locked: {} })}>{t('clearLocks', lang)}</button>
        </div>
      )}
    </section>
  );
}
