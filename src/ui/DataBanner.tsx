import type { DataMeta } from '../core/types';
import { t, type Lang } from '../i18n';

export const STALE_DAYS = 45;

export function DataBanner({ meta, lang, now = Date.now() }: { meta: DataMeta; lang: Lang; now?: number }) {
  const gen = Date.parse(meta.generatedAt);
  const ageDays = (now - gen) / 86_400_000;
  const stale = !Number.isFinite(gen) || ageDays > STALE_DAYS;
  const date = Number.isFinite(gen) ? new Date(gen).toISOString().slice(0, 10) : meta.generatedAt;
  return (
    <div className="data-banner">
      <span className="data-version">
        {t('dataVersion', lang)}: {t('dataSeason', lang)} {meta.season} · {t('dataPatch', lang)} {meta.patch} · {t('dataDate', lang)} {date}
      </span>
      {stale && <div className="data-stale" role="status">{t('dataStale', lang)}</div>}
    </div>
  );
}
