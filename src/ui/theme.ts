import type { Stat } from '../core/types';

/** Page and card backgrounds (docs/specs/2026-12-18-dark-style-redesign-design.md). */
export const BG = '#050506';
export const CARD = '#111114';
/** Accent before a spec is chosen. */
export const DEFAULT_ACCENT = '#2fe39a';

/** Standard WoW class colours by class id. */
export const CLASS_COLORS: Record<number, string> = {
  1: '#C69B6D', 2: '#F48CBA', 3: '#AAD372', 4: '#FFF468', 5: '#FFFFFF', 6: '#C41E3A', 7: '#0070DD',
  8: '#3FC7EB', 9: '#8788EE', 10: '#00FF98', 11: '#FF7C0A', 12: '#A330C9', 13: '#33937F',
};

/** Standard WoW item quality colours (poor … heirloom). */
export const QUALITY_COLORS: Record<number, string> = {
  0: '#9d9d9d', 1: '#ffffff', 2: '#1eff00', 3: '#0070dd', 4: '#a335ee', 5: '#ff8000', 6: '#e6cc80', 7: '#00ccff',
};

export const STAT_COLORS: Record<Stat, string> = { crit: '#c34dff', haste: '#ff8a1f', mastery: '#ffffff', vers: '#3bd5ff' };

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const toHex = (c: number[]) => `#${c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;

function luminance(hex: string): number {
  const [r, g, b] = rgb(hex).map((v) => v / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio of two #rrggbb colours. */
export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** `color` unchanged if it reaches `min` on `bg`, else mixed with white in 5 % steps until it does. */
export function readableOn(color: string, bg: string, min = 4.5): string {
  const base = rgb(color);
  for (let t = 0; t <= 1; t += 0.05) {
    const c = t === 0 ? color : toHex(base.map((v) => v + (255 - v) * t));
    if (contrast(c, bg) >= min) return c;
  }
  return '#ffffff';
}

export function accentVars(classId: number | null): { '--accent': string; '--accent-fg': string; '--accent-text': string } {
  const accent = (classId !== null && CLASS_COLORS[classId]) || DEFAULT_ACCENT;
  const fg = contrast(accent, '#000000') >= contrast(accent, '#ffffff') ? '#000000' : '#ffffff';
  return { '--accent': accent, '--accent-fg': fg, '--accent-text': readableOn(accent, CARD) };
}

export const qualityColor = (q: number): string => QUALITY_COLORS[q] ?? QUALITY_COLORS[1];
/** Item-name text: the quality colour, lightened only as far as a card needs for 4.5:1. */
export const qualityText = (q: number): string => readableOn(qualityColor(q), CARD);
