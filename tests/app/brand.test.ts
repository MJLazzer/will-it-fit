import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { en } from '../../src/i18n/en';
import { uk } from '../../src/i18n/uk';

// The site is Gearonome (gearonome.io): the header in both languages and the browser tab say so.
describe('site name', () => {
  it('header reads Gearonome in English and Ukrainian', () => {
    expect(en.appTitle).toBe('Gearonome');
    expect(uk.appTitle).toBe('Gearonome');
  });
  it('browser tab reads Gearonome', () => {
    expect(readFileSync('index.html', 'utf8')).toMatch(/<title>Gearonome: [^<]+<\/title>/);
  });
});
