import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { STATS } from '../../src/core/types';
import { BG, CARD, STAT_COLORS, accentVars, contrast, qualityColor, qualityText } from '../../src/ui/theme';

describe('contrast', () => {
  it('black on white is 21:1', () => {
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21, 5);
  });
});

describe('class accents meet WCAG AA (4.5:1)', () => {
  for (const classId of [null, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]) {
    it(`class ${classId}`, () => {
      const v = accentVars(classId);
      expect(contrast(v['--accent'], v['--accent-fg'])).toBeGreaterThanOrEqual(4.5);
      expect(contrast(v['--accent-text'], CARD)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(v['--accent-text'], BG)).toBeGreaterThanOrEqual(4.5);
    });
  }
  it('no spec gives the green default; a class gives its colour', () => {
    expect(accentVars(null)['--accent']).toBe('#2fe39a');
    expect(accentVars(11)['--accent']).toBe('#FF7C0A');
  });
});

describe('quality colours', () => {
  for (const q of [0, 1, 2, 3, 4, 5, 6, 7]) {
    it(`quality ${q} name text is readable on a card`, () => {
      expect(contrast(qualityText(q), CARD)).toBeGreaterThanOrEqual(4.5);
    });
  }
  it('keeps the exact game colour for borders and lightens only text that needs it', () => {
    expect(qualityColor(4)).toBe('#a335ee');
    expect(qualityText(1)).toBe('#ffffff');
    expect(qualityText(3)).not.toBe('#0070dd');
    expect(qualityText(4)).not.toBe('#a335ee');
  });
  it('an unknown quality falls back to common white', () => {
    expect(qualityColor(99)).toBe('#ffffff');
  });
});

describe('stat colours', () => {
  for (const s of STATS) {
    it(`${s} is readable on a card`, () => {
      expect(contrast(STAT_COLORS[s], CARD)).toBeGreaterThanOrEqual(4.5);
    });
  }
});

describe('app.css', () => {
  const css = readFileSync('src/ui/app.css', 'utf8');
  it('app.css is dark only', () => {
    expect(css).toContain('color-scheme: dark');
    expect(css).not.toContain('prefers-color-scheme');
  });
  it('accent-filled controls use --accent-fg', () => {
    for (const sel of ['button.active', 'button.primary', '.badge']) {
      const rule = new RegExp(`(^|\\n)${sel.replace('.', '\\.')} \\{([^}]*)\\}`).exec(css)?.[2] ?? '';
      expect(rule, sel).toMatch(/background: var\(--accent\)/);
      expect(rule, sel).toMatch(/color: var\(--accent-fg\)/);
    }
  });
});

describe('stat bar labels', () => {
  const css = readFileSync('src/ui/app.css', 'utf8');
  it('never break inside a word and keep a wide name column on phones (Універсальність)', () => {
    expect(/\.stat-bars \.lbl \{[^}]*overflow-wrap: normal/.exec(css)).not.toBeNull();
    const phone = css.slice(css.indexOf('@media (max-width: 600px)'));
    expect(phone).toMatch(/\.stat-bars \.bar \{[^}]*grid-template-columns: 7rem/);
  });
});

describe('locked items sit right after the targets', () => {
  const css = readFileSync('src/ui/app.css', 'utf8');
  it('phones: settings, locked items, options, results', () => {
    expect(css).toMatch(/main\.layout > \.col-locks \{ order: 1; \}/);
    expect(css).toMatch(/main\.layout > \.col-options \{ order: 2; \}/);
    expect(css).toMatch(/main\.layout > \.col-results \{ order: 3; \}/);
  });
  it('wide screens: locked items in row 3, options in row 4, results beside all of them', () => {
    const wide = css.slice(css.indexOf('@media (min-width: 1100px)'));
    expect(wide).toMatch(/\.col-locks \{ grid-row: 3; \}/);
    expect(wide).toMatch(/\.col-options \{ grid-row: 4; \}/);
    expect(wide).toMatch(/\.col-results \{[^}]*grid-row: 2 \/ span 3/);
  });
});
