import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { CLASS_COLORS } from '../../src/ui/theme';

const css = readFileSync(new URL('../../src/ui/classPatterns.css', import.meta.url), 'utf8');

describe('class background tiles', () => {
  it('every class has its own tile', () => {
    for (const id of Object.keys(CLASS_COLORS)) expect(css).toContain(`.app[data-class="${id}"] { --pattern: url("data:image/svg+xml,`);
  });
  it('the tiles are inline and load nothing from elsewhere', () => {
    expect(css.replaceAll("xmlns='http://www.w3.org/2000/svg'", '')).not.toMatch(/https?:/);
  });
});
