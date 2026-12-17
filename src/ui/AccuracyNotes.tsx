import type { SeasonData } from '../core/types';
import { t, type Lang } from '../i18n';
import { accuracyNotes } from './derive';
import type { Inputs } from './state';

/** Talent warning (spec §11). (Choice / tiered stat talents and Touch of Elune are counted now, so no per-spec gap notes.) */
export function AccuracyNotes({ inputs, data, lang }: { inputs: Inputs; data: SeasonData; lang: Lang }) {
  const n = accuracyNotes(inputs, data);
  if (!n.noTalents) return null;
  return (
    <div className="accuracy-notes">
      {n.noTalents && <p className="banner warn" role="status">{t('noTalentsWarning', lang)}</p>}
    </div>
  );
}
