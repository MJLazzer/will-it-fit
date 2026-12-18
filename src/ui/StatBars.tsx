import type { CSSProperties } from 'react';
import { STATS, type Stat, type StatVector } from '../core/types';
import { t, type Key, type Lang } from '../i18n';
import { STAT_COLORS } from './theme';

const STAT_KEY: Record<Stat, Key> = { crit: 'statCrit', haste: 'statHaste', mastery: 'statMastery', vers: 'statVers' };

/** Full bar height: 1.15 × the largest achieved or target value, so no bar or tick is clipped; never zero. */
export function barScale(values: StatVector, targets: Partial<StatVector>): number {
  const all = [...STATS.map((s) => values[s]), ...STATS.flatMap((s) => (typeof targets[s] === 'number' ? [targets[s]!] : []))];
  return Math.max(1e-9, ...all) * 1.15;
}

const pct = (v: number, scale: number) => `${Math.max(0, (v / scale) * 100)}%`;

/** Visual summary of the result; the stats table next to it is the accessible record. */
export function StatBars({ values, targets, lang }: { values: StatVector; targets: Partial<StatVector>; lang: Lang }) {
  const scale = barScale(values, targets);
  return (
    <div className="stat-bars" aria-hidden="true">
      {STATS.map((s) => {
        const target = targets[s];
        return (
          <div key={s} className="bar" style={{ '--c': STAT_COLORS[s] } as CSSProperties}>
            {typeof target === 'number' && <div className="tgt" style={{ bottom: pct(target, scale) }} />}
            <div className="fill" style={{ height: pct(values[s], scale) }} />
            <div className="lbl"><b>{values[s].toFixed(2)}%</b><span>{t(STAT_KEY[s], lang)}</span></div>
          </div>
        );
      })}
    </div>
  );
}
