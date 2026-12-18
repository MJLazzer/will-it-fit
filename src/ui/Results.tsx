import { GearCompare } from './GearCompare';
import type { SimcProfile } from '../core/simc';
import { lockMatches } from '../solver/locks';
import { STATS, type Position, type SeasonData, type Stat, type StatVector } from '../core/types';
import type { RatingIgnoredReason } from '../core/candidates';
import { POSITIONS, groupOf, type Candidate, type Pick, type SolveResult, type SourceKind } from '../solver/model';
import { t, tf, type Key, type Lang } from '../i18n';
import type { IgnoredEntry } from './problem';
import type { Inputs } from './state';
import { ItemIcon } from './ItemIcon';
import { StatBars } from './StatBars';
import { qualityText } from './theme';

export const POS_KEY: Record<Position, Key> = {
  head: 'posHead', neck: 'posNeck', shoulder: 'posShoulder', back: 'posBack', chest: 'posChest', wrist: 'posWrist',
  hands: 'posHands', waist: 'posWaist', legs: 'posLegs', feet: 'posFeet', finger1: 'posFinger1', finger2: 'posFinger2',
  trinket1: 'posTrinket1', trinket2: 'posTrinket2', main_hand: 'posMainHand', off_hand: 'posOffHand',
};
export const STAT_KEY: Record<Stat, Key> = { crit: 'statCrit', haste: 'statHaste', mastery: 'statMastery', vers: 'statVers' };
const REASON_KEY: Record<RatingIgnoredReason, Key> = {
  unknown_item: 'reasonUnknownItem', not_usable: 'reasonNotUsable', unknown_ilvl: 'reasonUnknownIlvl',
  unknown_stats: 'reasonUnknownStats', unknown_gem: 'reasonUnknownGem', unknown_enchant: 'reasonUnknownEnchant',
};
/** Generic sources are translated by kind; the data's generic names (Delves, Prey) by name; instance and boss names stay English. */
const KIND_KEY: Partial<Record<SourceKind, Key>> = { bag: 'sourceBags', vault: 'sourceVault', crafted: 'sourceCrafting' };
const NAME_KEY: Record<string, Key> = { Delves: 'sourceDelves', Prey: 'sourcePrey' };
function sourceText(c: Candidate, lang: Lang): string {
  const key = (c.sourceKind && KIND_KEY[c.sourceKind]) ?? NAME_KEY[c.sourceLabel];
  return key ? t(key, lang) : c.sourceLabel;
}

/** Within ±HIT_PP percentage points the target counts as hit. */
const HIT_PP = 0.1;
/** Colour class by deviation in percentage points: a hit is green, over the target yellow, under it red. */
export function devClass(dev: number): 'dev-good' | 'dev-over' | 'dev-bad' {
  return Math.abs(dev) <= HIT_PP + 1e-9 ? 'dev-good' : dev > 0 ? 'dev-over' : 'dev-bad';
}
const fmtDev = (d: number) => `${d < 0 ? '−' : '+'}${Math.abs(d).toFixed(2)}`;
const fmtPct = (v: number) => `${v.toFixed(2)}%`;

/** Targeted stats the result misses by more than `threshold` percentage points, in stat order. */
export function missedStats(result: SolveResult, threshold = 0.5): { stat: Stat; dev: number }[] {
  return STATS.flatMap((stat) => { const dev = result.deviation[stat]; return typeof dev === 'number' && Math.abs(dev) > threshold ? [{ stat, dev }] : []; });
}

export interface ResultsProps {
  /** Season data, the export the result was computed with and its "now" percentages: the comparison needs them. */
  data?: SeasonData; profile?: SimcProfile | null; before?: StatVector | null;
  result: SolveResult;
  /** The inputs the result was computed from (targets, column shown next to it). */
  inputs: Inputs;
  /** The current locks (lock buttons edit these). */
  locked: Inputs['locked'];
  lang: Lang;
  onChange: (patch: Partial<Inputs>) => void;
  ignored: IgnoredEntry[];
  /** Average equipped ilvl from the SimC profile; null without a profile. */
  equippedAvgIlvl: number | null;
}

function PickRow({ pos, pk, locks, lang, onChange }: { pos: Position; pk: Pick; locks: Inputs['locked']; lang: Lang; onChange: (patch: Partial<Inputs>) => void }) {
  const c = pk.candidate;
  const slot = t(POS_KEY[pos], lang);
  // Rings / trinkets are pooled: a lock on either position of the group, exact or item lock, may hold this pick.
  const lockPos = groupOf(pos).positions.find((p) => { const l = locks[p]; return l !== undefined && lockMatches(l, c.id); });
  const locked = lockPos !== undefined;
  const toggle = () => {
    if (locked) { const { [lockPos]: _drop, ...rest } = locks; onChange({ locked: rest }); return; }
    onChange({ locked: { ...locks, [pos]: c.id } });
  };
  return (
    <tr data-testid="pick-row" className={locked ? 'locked' : undefined}>
      <th scope="row">{slot}</th>
      <td className="item">
        <ItemIcon icon={c.icon} quality={c.quality} />
        <span className="item-name" style={{ color: qualityText(c.quality) }}>{c.name}</span>
        {c.catalyzed && <> <span className="badge">{t('catalystBadge', lang)}</span></>}
        {c.craftedStats && (
          <small className="field-hint craft">{tf('craftWith', lang, { a: t(STAT_KEY[c.craftedStats[0]], lang), b: t(STAT_KEY[c.craftedStats[1]], lang) })}</small>
        )}
      </td>
      <td className="num" data-label={t('colIlvl', lang)}>{c.ilvl}</td>
      <td data-label={t('colSource', lang)}>{c.sourceKind === 'crafted' ? <span className="badge craft">{sourceText(c, lang)}</span> : sourceText(c, lang)}</td>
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

export function Results({ result, inputs, locked, lang, onChange, ignored, equippedAvgIlvl, data, profile = null, before = null }: ResultsProps) {
  const rows = POSITIONS.flatMap((pos) => { const pk = result.picks[pos]; return pk ? [{ pos, pk }] : []; });
  const hasSet = rows.length > 0;
  const weaker = hasSet && equippedAvgIlvl !== null && result.avgIlvl < equippedAvgIlvl - 1e-9;
  const weaponMeta = data?.specs.find((s) => s.id === inputs.specId)?.weaponMeta;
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
          <div className="result-top">
            {data && <GearCompare profile={profile} result={result} data={data} mode={inputs.mode} lang={lang} equippedAvg={equippedAvgIlvl} />}
            <StatBars values={result.percents[inputs.column]} targets={inputs.targets} before={before} lang={lang} />
          </div>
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
                {rows.map(({ pos, pk }) => <PickRow key={`${pos}:${pk.candidate.id}`} pos={pos} pk={pk} locks={locked} lang={lang} onChange={onChange} />)}
              </tbody>
            </table>
          </div>
          <small className="field-hint">{t('lockHint', lang)}</small>
          {weaponMeta && (
            <small className="field-hint">
              {tf('weaponMetaNote', lang, { source: weaponMeta.source === 'mythicstats' ? 'mythicstats.com' : 'murlok.io', date: weaponMeta.date })}
            </small>
          )}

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
                      <td className="num">{typeof dev === 'number' ? <span className={devClass(dev)}>{fmtDev(dev)}{devClass(dev) === 'dev-over' ? ` ${t('devOver', lang)}` : devClass(dev) === 'dev-bad' ? ` ${t('devUnder', lang)}` : ''}</span> : '—'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {missedStats(result).length > 0 && (
            <p className="hint miss-hint" data-testid="miss-hint">
              {tf('missHint', lang, { list: missedStats(result).map(({ stat, dev }) => `${t(STAT_KEY[stat], lang)} ${fmtDev(dev)}%`).join(', ') })}
            </p>
          )}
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
