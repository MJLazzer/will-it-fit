// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import { en } from '../../src/i18n/en';
import { uk } from '../../src/i18n/uk';
import { t, dicts, getStoredLang, storeLang } from '../../src/i18n';

describe('i18n', () => {
  afterEach(() => localStorage.clear());
  it('uk has exactly the same keys as en', () => {
    expect(Object.keys(uk).sort()).toEqual(Object.keys(en).sort());
  });
  it('translates', () => {
    expect(t('appTitle', 'en')).toBe(en.appTitle);
    expect(t('appTitle', 'uk')).toBe(uk.appTitle);
  });
  it('falls back to en when a key is missing', () => {
    const saved = (dicts.uk as Record<string, string>).appTitle;
    delete (dicts.uk as Record<string, string>).appTitle;
    try { expect(t('appTitle', 'uk')).toBe(en.appTitle); }
    finally { (dicts.uk as Record<string, string>).appTitle = saved; }
  });
  it('stores language in wsp.lang, default en', () => {
    expect(getStoredLang()).toBe('en');
    storeLang('uk');
    expect(localStorage.getItem('wsp.lang')).toBe('uk');
    expect(getStoredLang()).toBe('uk');
    localStorage.setItem('wsp.lang', 'xx');
    expect(getStoredLang()).toBe('en');
  });
});
