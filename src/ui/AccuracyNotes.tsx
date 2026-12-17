import type { SeasonData } from '../core/types';
import { t, tf, type Lang } from '../i18n';
import { accuracyNotes } from './derive';
import type { Inputs } from './state';

/** Talent warning (spec §11) and the known data gaps that apply to the chosen spec and race. */
export function AccuracyNotes({ inputs, data, lang }: { inputs: Inputs; data: SeasonData; lang: Lang }) {
  const n = accuracyNotes(inputs, data);
  if (!n.noTalents && n.skippedTalents.length === 0 && !n.nightElf) return null;
  return (
    <div className="accuracy-notes">
      {n.noTalents && <p className="banner warn" role="status">{t('noTalentsWarning', lang)}</p>}
      {n.skippedTalents.length > 0 && <small className="field-hint">{tf('gapSkippedTalents', lang, { talents: n.skippedTalents.join(', ') })}</small>}
      {n.nightElf && <small className="field-hint">{t('gapNightElf', lang)}</small>}
    </div>
  );
}
