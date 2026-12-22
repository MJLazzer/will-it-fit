import type { CSSProperties } from 'react';
import { STATS, type Stat, type StatVector } from '../core/types';
import { t, type Key, type Lang } from '../i18n';
import { STAT_COLORS } from './theme';
import { devClass, devText, HIT_PP } from './deviation';

const STAT_KEY: Record<Stat, Key> = { crit: 'statCrit', haste: 'statHaste', mastery: 'statMastery', vers: 'statVers' };

/** Full bar length: 1.15 × the largest achieved, "now" or target value, so no bar or tick is clipped; never zero. */
export function barScale(values: StatVector, targets: Partial<StatVector>, before?: StatVector | null): number {
  const all = [...STATS.map((s) => values[s]), ...STATS.flatMap((s) => (typeof targets[s] === 'number' ? [targets[s]!] : [])),
    ...(before ? STATS.map((s) => before[s]) : [])];
  return Math.max(1e-9, ...all) * 1.15;
}

/**
 * One scale per stat: the shared barScale, except for a stat whose own largest value is over OWN_SCALE_RATIO times
 * every other stat's (Mistweaver mastery, 250–1000 %): it gets its own, so the other bars do not shrink to slivers.
 */
export const OWN_SCALE_RATIO = 6;
export function barScales(values: StatVector, targets: Partial<StatVector>, before?: StatVector | null): Record<Stat, number> {
  const own = (s: Stat) => barScale({ ...zero, [s]: values[s] }, typeof targets[s] === 'number' ? { [s]: targets[s] } : {}, before ? { ...zero, [s]: before[s] } : null);
  const outliers = STATS.filter((s) => STATS.every((o) => o === s || own(s) > OWN_SCALE_RATIO * own(o)));
  const rest = STATS.filter((s) => !outliers.includes(s));
  const pick = (v: StatVector | null | undefined) => v && ({ ...zero, ...Object.fromEntries(rest.map((s) => [s, v[s]])) } as StatVector);
  const shared = barScale(pick(values)!, Object.fromEntries(rest.flatMap((s) => (typeof targets[s] === 'number' ? [[s, targets[s]]] : []))), pick(before));
  return Object.fromEntries(STATS.map((s) => [s, outliers.includes(s) ? own(s) : shared])) as Record<Stat, number>;
}
const zero: StatVector = { crit: 0, haste: 0, mastery: 0, vers: 0 };

const pct = (v: number, scale: number) => `${Math.max(0, (v / scale) * 100)}%`;

/** Visual summary of the result, one horizontal bar per stat (a thin grey "now" bar above it when `before` is given).
 *  The stats table in Results is the accessible record. */
export function StatBars({ values, targets, before, deviation, lang, unit = () => 1 }:
  { values: StatVector; targets: Partial<StatVector>; before?: StatVector | null; deviation?: Partial<StatVector>; lang: Lang;
    /** Hit tolerance per stat in HIT_PP units (see statUnit). */ unit?: (s: Stat) => number }) {
  const scales = barScales(values, targets, before);
  return (
    <>
      <div className={`stat-bars${before ? ' with-before' : ''}`} aria-hidden="true">
        {STATS.map((s) => {
          const target = targets[s];
          const dev = deviation?.[s];
          const scale = scales[s];
          return (
            <div key={s} className="bar" style={{ '--c': STAT_COLORS[s] } as CSSProperties}>
              <div className="lbl">
                <span>{t(STAT_KEY[s], lang)}</span><b>{values[s].toFixed(2)}%</b>
                {before && <span className="was">{before[s].toFixed(2)}%</span>}
              </div>
              <div className="track">
                {before && <div className="fill old" style={{ width: pct(before[s], scale) }} />}
                <div className="fill" style={{ width: pct(values[s], scale) }}>
                  {typeof target === 'number' && values[s] - target > HIT_PP * unit(s) + 1e-9 && (
                    <div className="over-part" style={{ width: `${((values[s] - target) / values[s]) * 100}%` }} />
                  )}
                </div>
                {typeof target === 'number' && <div className="tgt" style={{ left: pct(target, scale) }} />}
              </div>
              <div className="gap">
                {typeof target === 'number' && <span className="tgt-text">{t('barsTarget', lang)} {target.toFixed(2)}%</span>}
                {typeof target === 'number' && typeof dev === 'number' && <span className={`dev ${devClass(dev, unit(s))}`}>{devText(dev, lang, unit(s))}</span>}
              </div>
            </div>
          );
        })}
      </div>
      {before && (
        <p className="bars-legend" aria-hidden="true">
          <span><i className="sw old" />{t('barsNow', lang)}</span><span><i className="sw" />{t('barsAfter', lang)}</span>
          <span><i className="sw tg" />{t('barsTarget', lang)}</span>
        </p>
      )}
    </>
  );
}
