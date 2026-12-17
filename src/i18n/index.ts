import { useCallback, useState } from 'react';
import { en } from './en';
import { uk } from './uk';

export type Lang = 'en' | 'uk';
export type Key = keyof typeof en;
export const LANGS: Lang[] = ['en', 'uk'];
export const LANG_KEY = 'wsp.lang';

/** Exposed (and mutable) so tests can check the fallback. */
export const dicts: Record<Lang, Partial<Record<Key, string>>> = { en, uk };

export function t(key: Key, lang: Lang): string {
  return dicts[lang]?.[key] ?? en[key] ?? key;
}

export function getStoredLang(): Lang {
  try {
    const v = localStorage.getItem(LANG_KEY);
    return v === 'uk' || v === 'en' ? v : 'en';
  } catch { return 'en'; }
}

export function storeLang(l: Lang): void {
  try { localStorage.setItem(LANG_KEY, l); } catch { /* storage unavailable */ }
}

export function useLang(): [Lang, (l: Lang) => void] {
  const [lang, setLangState] = useState<Lang>(getStoredLang);
  const setLang = useCallback((l: Lang) => { storeLang(l); setLangState(l); }, []);
  return [lang, setLang];
}

/** t() plus `{name}` placeholder substitution. */
export function tf(key: Key, lang: Lang, vars: Record<string, string | number>): string {
  return t(key, lang).replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
}
