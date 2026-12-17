import { STATS, type Position, type Stat } from '../core/types';
import { VAULT_LABEL, type RatingIgnoredReason } from '../core/candidates';
import { POSITIONS, type Pick, type SolveResult } from '../solver/model';
import { t, tf, type Key, type Lang } from '../i18n';
import type { IgnoredEntry } from './problem';
import type { Inputs } from './state';

export const POS_KEY: Record<Position, Key> = {
  head: 'posHead', neck: 'posNeck', shoulder: 'posShoulder', back: 'posBack', chest: 'posChest', wrist: 'posWrist',
  hands: 'posHands', waist: 'posWaist', legs: 'posLegs', feet: 'posFeet', finger1: 'posFinger1', finger2: 'posFinger2',
  trinket1: 'posTrinket1', trinket2: 'posTrinket2', main_hand: 'posMainHand', off_hand: 'posOffHand',
};
const STAT_KEY: Record<Stat, Key> = { crit: 'statCrit', haste: 'statHaste', mastery: 'statMastery', vers: 'statVers' };
const REASON_KEY: Record<RatingIgnoredReason, Key> = {
  unknown_item: 'reasonUnknownItem', not_usable: 'reasonNotUsable', unknown_ilvl: 'reasonUnknownIlvl',
  unknown_stats: 'reasonUnknownStats', unknown_gem: 'reasonUnknownGem', unknown_enchant: 'reasonUnknownEnchant',
};
/** Generic source labels (from the data's source kinds and the candidate builder); instance and boss names stay English. */
const SOURCE_KEY: Record<string, Key> = {
  Bags: 'sourceBags', [VAULT_LABEL]: 'sourceVault', Crafting: 'sourceCrafting', Delves: 'sourceDelves', Prey: 'sourcePrey',
};

/** Colour class by |deviation| in percentage points. */
export function devClass(dev: number): 'dev-good' | 'dev-warn' | 'dev-bad' {
  const a = Math.abs(dev);
  return a <= 0.5 + 1e-9 ? 'dev-good' : a <= 2 + 1e-9 ? 'dev-warn' : 'dev-bad';
}
const fmtDev = (d: number) => `${d < 0 ? '−' : '+'}${Math.abs(d).toFixed(2)}`;
const fmtPct = (v: number) => `${v.toFixed(2)}%`;

export interface ResultsProps {
  result: SolveResult;
  inputs: Inputs;
  lang: Lang;
  onChange: (i: Inputs) => void;
  ignored: IgnoredEntry[];
  /** Average equipped ilvl from the SimC profile; null without a profile. */
  equippedAvgIlvl: number | null;
}

function PickRow({ pos, pk, inputs, lang, onChange }: { pos: Position; pk: Pick; inputs: Inputs; lang: Lang; onChange: (i: Inputs) => void }) {
  const c = pk.candidate;
  const slot = t(POS_KEY[pos], lang);
  const locked = inputs.locked[pos] === c.id;
  const toggle = () => {
    const { [pos]: _drop, ...rest } = inputs.locked;
    onChange({ ...inputs, locked: locked ? rest : { ...rest, [pos]: c.id } });
  };
  return (
    <tr data-testid="pick-row" className={locked ? 'locked' : undefined}>
      <th scope="row">{slot}</th>
      <td className="item">
        <span className="item-name">{c.name}</span>
        {c.catalyzed && <> <span className="badge">{t('catalystBadge', lang)}</span></>}
        {c.craftedStats && (
          <small className="field-hint craft">{tf('craftWith', lang, { a: t(STAT_KEY[c.craftedStats[0]], lang), b: t(STAT_KEY[c.craftedStats[1]], lang) })}</small>
        )}
      </td>
      <td className="num" data-label={t('colIlvl', lang)}>{c.ilvl}</td>
      <td data-label={t('colSource', lang)}>{SOURCE_KEY[c.sourceLabel] ? t(SOURCE_KEY[c.sourceLabel], lang) : c.sourceLabel}</td>
      <td data-label={t('colGems', lang)} className={pk.gems.length ? undefined : 'empty'}>{pk.gems.length > 0 && <>{pk.gems.map((g) => g.name).join(', ')}{pk.addedSocket && ` (${t('addedSocket', lang)})`}</>}</td>
      <td data-label={t('colEnchant', lang)} className={pk.enchant ? undefined : 'empty'}>{pk.enchant?.name}</td>
      <td className="lock-cell">
        <button type="button" className={`small${locked ? ' active' : ''}`} aria-pressed={locked}
          aria-label={tf(locked ? 'unlockAria' : 'lockAria', lang, { slot })} onClick={toggle}>
          {t(locked ? 'unlock' : 'lock', lang)}
        </button>
      </td>
    </tr>
  );
}

export function Results({ result, inputs, lang, onChange, ignored, equippedAvgIlvl }: ResultsProps) {
  const rows = POSITIONS.flatMap((pos) => { const pk = result.picks[pos]; return pk ? [{ pos, pk }] : []; });
  const hasSet = rows.length > 0;
  const weaker = hasSet && equippedAvgIlvl !== null && result.avgIlvl < equippedAvgIlvl - 1e-9;
  return (
    <section className="panel results" aria-labelledby="results-title">
      <h2 id="results-title">{t('resultsTitle', lang)}</h2>
      {result.status === 'time_limit' && hasSet && <p className="banner warn" role="status">{t('bannerTimeLimit', lang)}</p>}
      {result.status === 'time_limit' && !hasSet && <p className="banner bad" role="alert">{t('bannerNoSetInTime', lang)}</p>}
      {result.status === 'infeasible' && <p className="banner bad" role="alert">{t('bannerInfeasible', lang)}</p>}
      {weaker && (
        <p className="banner warn" role="status">
          {tf('bannerWeaker', lang, { set: result.avgIlvl.toFixed(1), current: equippedAvgIlvl!.toFixed(1) })}
        </p>
      )}

      {hasSet && (
        <>
          <div className="table-wrap">
            <table className="picks cards">
              <thead>
                <tr>
                  <th scope="col">{t('colSlot', lang)}</th><th scope="col">{t('colItem', lang)}</th><th scope="col">{t('colIlvl', lang)}</th>
                  <th scope="col">{t('colSource', lang)}</th><th scope="col">{t('colGems', lang)}</th><th scope="col">{t('colEnchant', lang)}</th>
                  <th scope="col"><span className="sr-only">{t('lock', lang)}</span></th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({ pos, pk }) => <PickRow key={`${pos}:${pk.candidate.id}`} pos={pos} pk={pk} inputs={inputs} lang={lang} onChange={onChange} />)}
              </tbody>
            </table>
          </div>
          <small className="field-hint">{t('lockHint', lang)}</small>

          <ul className="result-facts">
            {inputs.column === 'withBuffs' && result.flask && <li>{t('flask', lang)}: {result.flask.name}</li>}
            {inputs.column === 'withBuffs' && result.food && <li>{t('food', lang)}: {result.food.name}</li>}
            <li>{tf('catalystUsed', lang, { n: result.catalystUsed })}</li>
            <li>{tf('avgIlvl', lang, { n: result.avgIlvl.toFixed(1) })}</li>
          </ul>

          <div className="table-wrap">
            <table className="stats">
              <thead>
                <tr>
                  <th scope="col">{t('colStat', lang)}</th><th scope="col">{t('colTarget', lang)}</th>
                  <th scope="col" className={inputs.column === 'noBuffs' ? 'target-col' : undefined}>{t('colNoBuffs', lang)}</th>
                  <th scope="col" className={inputs.column === 'withBuffs' ? 'target-col' : undefined}>{t('colWithBuffs', lang)}</th>
                  <th scope="col">{t('colDeviation', lang)}</th>
                </tr>
              </thead>
              <tbody>
                {STATS.map((s) => {
                  const target = inputs.targets[s];
                  const dev = result.deviation[s];
                  return (
                    <tr key={s}>
                      <th scope="row">{t(STAT_KEY[s], lang)}</th>
                      <td className="num">{typeof target === 'number' ? fmtPct(target) : '—'}</td>
                      <td className="num">{fmtPct(result.percents.noBuffs[s])}</td>
                      <td className="num">{fmtPct(result.percents.withBuffs[s])}</td>
                      <td className="num">{typeof dev === 'number' ? <span className={devClass(dev)}>{fmtDev(dev)}</span> : '—'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}

      {ignored.length > 0 && (
        <>
          <h3 id="ignored-title">{t('ignoredTitle', lang)}</h3>
          <ul aria-labelledby="ignored-title" className="ignored">
            {ignored.map((i, n) => <li key={n}>{i.name} — {t(REASON_KEY[i.reason], lang)}</li>)}
          </ul>
        </>
      )}
    </section>
  );
}
