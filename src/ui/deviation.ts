import { t, type Lang } from '../i18n';

/** Within ±HIT_PP percentage points the target counts as hit. */
export const HIT_PP = 0.1;
/** Colour class by deviation in percentage points: a hit is green, over the target yellow, under it red. */
export function devClass(dev: number): 'dev-good' | 'dev-over' | 'dev-bad' {
  return Math.abs(dev) <= HIT_PP + 1e-9 ? 'dev-good' : dev > 0 ? 'dev-over' : 'dev-bad';
}
export const fmtDev = (d: number) => `${d < 0 ? '−' : '+'}${Math.abs(d).toFixed(2)}`;
/** "+0.22 over", "−1.50 under", or just "−0.07" for a hit: as in the stats table. */
export function devText(dev: number, lang: Lang): string {
  const c = devClass(dev);
  return `${fmtDev(dev)}${c === 'dev-over' ? ` ${t('devOver', lang)}` : c === 'dev-bad' ? ` ${t('devUnder', lang)}` : ''}`;
}
