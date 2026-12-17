import { LANGS, t, type Lang } from '../i18n';

const LABEL: Record<Lang, string> = { en: 'EN', uk: 'UA' };

export function LangSwitch({ lang, onChange }: { lang: Lang; onChange: (l: Lang) => void }) {
  return (
    <div className="lang-switch" role="group" aria-label={t('language', lang)}>
      {LANGS.map((l) => (
        <button key={l} type="button" className={l === lang ? 'active' : ''} aria-pressed={l === lang} lang={l} onClick={() => onChange(l)}>
          {LABEL[l]}
        </button>
      ))}
    </div>
  );
}
