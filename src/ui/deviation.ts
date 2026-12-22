import { t, type Lang } from '../i18n';
import { missWeight } from '../core/stats';
import type { Stat } from '../core/types';

/** Within ±HIT_PP percentage points the target counts as hit. */
export const HIT_PP = 0.1;
/** Colour class by deviation in percentage points: a hit is green, over the target yellow, under it red. */
/** `unit`: what 1 point of HIT_PP is for this stat (1, or 31.185 for Mistweaver mastery: see statUnit). */
export function devClass(dev: number, unit = 1): 'dev-good' | 'dev-over' | 'dev-bad' {
  return Math.abs(dev) <= HIT_PP * unit + 1e-9 ? 'dev-good' : dev > 0 ? 'dev-over' : 'dev-bad';
}
/** Percentage points of `stat` that count like 1 point of crit (the inverse of the search's miss weight). */
export const statUnit = (stat: Stat, masteryCoef: number) => 1 / missWeight(stat, masteryCoef);
export const fmtDev = (d: number) => `${d < 0 ? '−' : '+'}${Math.abs(d).toFixed(2)}`;
/** "+0.22 over", "−1.50 under", or just "−0.07" for a hit: as in the stats table. */
export function devText(dev: number, lang: Lang, unit = 1): string {
  const c = devClass(dev, unit);
  return `${fmtDev(dev)}${c === 'dev-over' ? ` ${t('devOver', lang)}` : c === 'dev-bad' ? ` ${t('devUnder', lang)}` : ''}`;
}
