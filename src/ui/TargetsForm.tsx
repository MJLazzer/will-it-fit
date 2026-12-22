import { useMemo } from 'react';
import { STATS, type Stat, type SeasonData } from '../core/types';
import { t, tf, type Lang } from '../i18n';
import type { Key } from '../i18n';
import { currentMissesConsumables, currentPercents, targetRatings } from './derive';
import { AccuracyNotes } from './AccuracyNotes';
import { NumField, numberParser, type Parse } from './NumField';
import { targetMaxPct } from '../core/stats';
import type { Inputs } from './state';

export interface FormProps { inputs: Inputs; data: SeasonData; lang: Lang; onChange: (i: Inputs) => void; }

const STAT_KEY: Record<Stat, Key> = { crit: 'statCrit', haste: 'statHaste', mastery: 'statMastery', vers: 'statVers' };
/** Parsers by highest accepted %, so each field's parse stays the same object while its limit does not change. */
const parsers = new Map<number, Parse>();
function targetParse(max: number): Parse {
  if (!parsers.has(max)) parsers.set(max, numberParser({ min: 0, max, maxDecimals: 2 }));
  return parsers.get(max)!;
}

function withStat(map: Partial<Record<Stat, number>>, stat: Stat, v: number | null): Partial<Record<Stat, number>> {
  const { [stat]: _drop, ...rest } = map;
  return v === null ? rest : { ...rest, [stat]: v };
}

export function TargetsForm({ inputs, data, lang, onChange }: FormProps) {
  // Depends on the whole inputs object: a hand-picked field list missed timeOfDay once. Cheap enough to recompute per edit.
  const current = useMemo(() => currentPercents(inputs, data), [inputs, data]);
  const needed = useMemo(() => targetRatings(inputs, data), [inputs, data]);
  // Mastery may go past 100 % (Mistweaver's sheet shows hundreds): the limit follows the spec, or the highest of all with none.
  const spec = data.specs.find((x) => x.id === inputs.specId);
  const coef = spec ? spec.masteryCoef : Math.max(1, ...data.specs.map((x) => x.masteryCoef));
  return (
    <section className="panel" aria-labelledby="targets-title">
      <h2 id="targets-title">{t('targetsTitle', lang)}</h2>
      <p className="hint">{t('targetsHint', lang)}</p>
      <div className="stat-grid">
        {STATS.map((s) => {
          const stat = t(STAT_KEY[s], lang);
          const approx = current && current.ignored.length > 0;
          return (
            <div className="stat-row" key={s}>
              <NumField
                label={tf('targetLabel', lang, { stat })} value={inputs.targets[s]} parse={targetParse(targetMaxPct(s, coef))}
                error={tf('errPercentMax', lang, { max: targetMaxPct(s, coef) })}
                onValue={(v) => onChange({ ...inputs, targets: withStat(inputs.targets, s, v) })}
                after={current && (
                  <span className="current-pct" data-testid={`current-${s}`}
                    title={approx ? tf('currentApprox', lang, { items: current.ignored.join(', ') }) : undefined}>
                    {approx ? '≈ ' : ''}{tf('currentPct', lang, { value: current.pct[s].toFixed(2), rating: Math.round(current.rating[s]) })}
                  </span>
                )}
              />
              {needed?.[s] !== undefined && (
                <small className="field-hint target-rating" data-testid={`target-rating-${s}`}>{tf('targetRating', lang, { n: needed[s]! })}</small>
              )}
            </div>
          );
        })}
      </div>
      {current && currentMissesConsumables(inputs) && (
        <small className="field-hint" data-testid="current-buffs-hint">{t('currentNoConsumables', lang)}</small>
      )}
      <AccuracyNotes inputs={inputs} data={data} lang={lang} />
    </section>
  );
}
