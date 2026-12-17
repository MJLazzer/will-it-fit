import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

const css = readFileSync('src/ui/app.css', 'utf8');
const light = /^:root \{([^}]*)\}/m.exec(css)![1];
const dark = /prefers-color-scheme: dark\) \{ :root \{([^}]*)\}/.exec(css)![1];
const varOf = (block: string, name: string) => new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})`).exec(block)?.[1];

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

describe('accent colours meet WCAG AA (4.5:1) for text', () => {
  for (const [scheme, block] of [['light', light], ['dark', dark]] as const) {
    it(`${scheme}: text on the accent`, () => {
      const accent = varOf(block, 'accent'), fg = varOf(block, 'accent-fg');
      expect(accent).toBeDefined();
      expect(fg).toBeDefined();
      expect(contrast(accent!, fg!)).toBeGreaterThanOrEqual(4.5);
    });
  }
  it('accent-filled controls use --accent-fg, not a fixed white', () => {
    for (const sel of ['button.active', 'button.primary', '.badge']) {
      const rule = new RegExp(`(^|\\n)${sel.replace('.', '\\.')} \\{([^}]*)\\}`).exec(css)?.[2] ?? '';
      expect(rule, sel).toMatch(/background: var\(--accent\)/);
      expect(rule, sel).toMatch(/color: var\(--accent-fg\)/);
    }
  });
});
