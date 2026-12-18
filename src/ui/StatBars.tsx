import type { CSSProperties } from 'react';
import { STATS, type Stat, type StatVector } from '../core/types';
import { t, type Key, type Lang } from '../i18n';
import { STAT_COLORS } from './theme';
import { devClass, devText, HIT_PP } from './deviation';

const STAT_KEY: Record<Stat, Key> = { crit: 'statCrit', haste: 'statHaste', mastery: 'statMastery', vers: 'statVers' };

/** Full bar height: 1.15 × the largest achieved, "now" or target value, so no bar or tick is clipped; never zero. */
export function barScale(values: StatVector, targets: Partial<StatVector>, before?: StatVector | null): number {
  const all = [...STATS.map((s) => values[s]), ...STATS.flatMap((s) => (typeof targets[s] === 'number' ? [targets[s]!] : [])),
    ...(before ? STATS.map((s) => before[s]) : [])];
  return Math.max(1e-9, ...all) * 1.15;
}

/** The value label fills the lowest third of a bar: a target tick below that gets no text (the table still has it). */
const LABEL_ZONE = 0.35;
const pct = (v: number, scale: number) => `${Math.max(0, (v / scale) * 100)}%`;

/** Visual summary of the result (grey "now" bars when `before` is given); the stats table next to it is the accessible record. */
export function StatBars({ values, targets, before, deviation, lang }:
  { values: StatVector; targets: Partial<StatVector>; before?: StatVector | null; deviation?: Partial<StatVector>; lang: Lang }) {
  const scale = barScale(values, targets, before);
  return (
    <>
      <div className={`stat-bars${before ? ' with-before' : ''}`} aria-hidden="true">
        {STATS.map((s) => {
          const target = targets[s];
          return (
            <div key={s} className="bar" style={{ '--c': STAT_COLORS[s] } as CSSProperties}>
              {typeof target === 'number' && (
                <div className="tgt" style={{ bottom: pct(target, scale) }}>
                  {target / scale >= LABEL_ZONE && <span>{t('barsTarget', lang)} {target.toFixed(2)}%</span>}
                </div>
              )}
              <div className="pair">
                {before && <div className="fill old" style={{ height: pct(before[s], scale) }} />}
                <div className="fill" style={{ height: pct(values[s], scale) }}>
                  {typeof target === 'number' && values[s] - target > HIT_PP + 1e-9 && (
                    <div className="over-part" style={{ height: `${((values[s] - target) / values[s]) * 100}%` }} />
                  )}
                </div>
              </div>
              <div className="lbl">
                {before && <span className="was">{before[s].toFixed(2)}%</span>}
                <b>{values[s].toFixed(2)}%</b><span>{t(STAT_KEY[s], lang)}</span>
                {typeof target === 'number' && typeof deviation?.[s] === 'number' && (
                  <span className={`dev ${devClass(deviation[s]!)}`}>{devText(deviation[s]!, lang)}</span>
                )}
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
