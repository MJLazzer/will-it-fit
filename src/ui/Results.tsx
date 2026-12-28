import { useState } from 'react';
import { GearCompare } from './GearCompare';
import { devClass, devText, fmtDev, HIT_PP, statUnit } from './deviation';
import type { SimcProfile } from '../core/simc';
import { lockMatches } from '../solver/locks';
import { STATS, type Position, type SeasonData, type SpecDef, type Stat, type StatVector } from '../core/types';
import { TRINKET_MIN_SHARE } from '../core/trinketMeta';
import type { RatingIgnoredReason } from '../core/candidates';
import { POSITIONS, groupOf, type Candidate, type Pick, type SolveResult, type SourceKind } from '../solver/model';
import { t, tf, type Key, type Lang } from '../i18n';
import type { Gaps, IgnoredEntry } from './problem';
import { encodeInputs, type Inputs } from './state';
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
/** `heroTop`: the Hero track's last level. A raid drop above it exists only from the Mythic raid, so say so. */
function sourceText(c: Candidate, lang: Lang, heroTop?: number): string {
  const key = (c.sourceKind && KIND_KEY[c.sourceKind]) ?? NAME_KEY[c.sourceLabel];
  const text = key ? t(key, lang) : c.sourceLabel;
  return c.sourceKind === 'raid' && heroTop !== undefined && c.ilvl > heroTop ? tf('sourceMythic', lang, { source: text }) : text;
}

export { devClass };
const fmtPct = (v: number) => `${v.toFixed(2)}%`;

/** Targeted stats the result misses by more than `threshold` percentage points, in stat order. */
export function missedStats(result: SolveResult, threshold = 0.5, unit: (s: Stat) => number = () => 1): { stat: Stat; dev: number }[] {
  return STATS.flatMap((stat) => { const dev = result.deviation[stat]; return typeof dev === 'number' && Math.abs(dev) > threshold * unit(stat) ? [{ stat, dev }] : []; });
}

export interface ResultsProps {
  /** Season data, the export the result was computed with and its "now" percentages: the comparison needs them. */
  data?: SeasonData; profile?: SimcProfile | null; before?: StatVector | null;
  /** Slots with nothing to wear and tier slots on offer: say why there is no set. */
  gaps?: Gaps | null;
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

/** A padlock, open or shut; the button around it carries the words. */
function LockIcon({ open }: { open: boolean }) {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
      <rect x="3" y="7" width="10" height="7" rx="1.5" fill="currentColor" />
      <path d={open ? 'M5 7V5a3 3 0 0 1 5.8-1.1' : 'M5 7V5a3 3 0 0 1 6 0v2'} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

/** How many of the targets the set lands on. */
export function hitCount(result: SolveResult, inputs: Inputs, data?: SeasonData): { hit: number; total: number } {
  const coef = data?.specs.find((s) => s.id === inputs.specId)?.masteryCoef ?? 1;
  const targeted = STATS.filter((s) => typeof inputs.targets[s] === 'number' && typeof result.deviation[s] === 'number');
  return { hit: targeted.filter((s) => Math.abs(result.deviation[s]!) <= HIT_PP * statUnit(s, coef) + 1e-9).length, total: targeted.length };
}

/** Copies a link that opens the page with the same settings (no SimC export in it). */
function CopyLink({ inputs, lang }: { inputs: Inputs; lang: Lang }) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const link = `${window.location.origin}${window.location.pathname}#${encodeInputs(inputs)}`;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setState('copied');
    } catch { setState('failed'); }
  };
  return (
    <span className="copy-link">
      <button type="button" className="small" onClick={copy}>{t('copyLink', lang)}</button>
      <span role="status" className="field-hint">{state === 'idle' ? '' : t(state === 'copied' ? 'copyLinkDone' : 'copyLinkFailed', lang)}</span>
      {state === 'failed' && <input type="text" readOnly value={link} aria-label={t('copyLinkField', lang)} onFocus={(e) => e.target.select()} />}
    </span>
  );
}

/** Above the dolls: how many targets the set hits, its item level, and what it misses. */
function Summary({ result, inputs, data, lang, unit }: { result: SolveResult; inputs: Inputs; data?: SeasonData; lang: Lang; unit: (s: Stat) => number }) {
  const { hit, total } = hitCount(result, inputs, data);
  const missed = missedStats(result, HIT_PP, unit);
  return (
    <div className="result-summary" data-testid="result-summary">
      {total > 0 && (
        <div className={`sum-hit ${hit === total ? 'all' : hit === 0 ? 'none' : 'some'}`}>
          <b>{hit}/{total}</b>
          <span>{t('summaryHit', lang)}</span>
        </div>
      )}
      <div className="sum-ilvl"><b>{result.avgIlvl.toFixed(1)}</b><span>{t('summaryIlvl', lang)}</span></div>
      {missed.length > 0 && (
        <div className="sum-miss">
          <span>{t('summaryMissed', lang)}</span>
          {missed.map(({ stat, dev }) => <b key={stat} className={devClass(dev, unit(stat))}>{t(STAT_KEY[stat], lang)} {fmtDev(dev)}%</b>)}
        </div>
      )}
    </div>
  );
}

function PickRow({ pos, pk, heroTop, locks, lang, onChange }: { pos: Position; pk: Pick; heroTop?: number; locks: Inputs['locked']; lang: Lang; onChange: (patch: Partial<Inputs>) => void }) {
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
        <div className="item-cell">
          <ItemIcon icon={c.icon} quality={c.quality} />
          <div className="item-text">
            <span className="item-name" style={{ color: qualityText(c.quality) }}>{c.name}</span>
            {c.catalyzed && <> <span className="badge">{t('catalystBadge', lang)}</span></>}
            {c.ascended && <> <span className="badge" title={t('tipAscended', lang)}>{t('ascendedBadge', lang)}</span></>}
            {c.pastSeason && <> <span className="badge old" title={t('tipPastSeason', lang)}>{t('pastSeasonBadge', lang)}</span></>}
            {c.craftedStats && (
              <small className="field-hint craft">{tf('craftWith', lang, { a: t(STAT_KEY[c.craftedStats[0]], lang), b: t(STAT_KEY[c.craftedStats[1]], lang) })}</small>
            )}
          </div>
        </div>
      </td>
      <td className="num" data-label={t('colIlvl', lang)}>{c.ilvl}</td>
      <td className="src" data-label={t('colSource', lang)}>{c.sourceKind === 'crafted' ? <span className="badge craft">{sourceText(c, lang)}</span> : sourceText(c, lang, heroTop)}</td>
      <td data-label={t('colGems', lang)} className={pk.gems.length ? 'extra' : 'extra empty'}>{pk.gems.length > 0 && <>{pk.gems.map((g) => g.name).join(', ')}{pk.addedSocket && ` (${t('addedSocket', lang)})`}</>}</td>
      <td data-label={t('colEnchant', lang)} className={pk.enchant ? 'extra' : 'extra empty'}>{pk.enchant?.name}</td>
      <td className="lock-cell">
        <button type="button" className={`icon-btn${locked ? ' active' : ''}`} aria-pressed={locked}
          title={t(locked ? 'unlock' : 'lock', lang)}
          aria-label={tf(locked ? 'unlockAria' : 'lockAria', lang, { slot })} onClick={toggle}>
          <LockIcon open={!locked} />
        </button>
      </td>
    </tr>
  );
}

/** Healer specs: Liquid Armory does not rank their trinkets, QE Live does. */
const HEALERS = new Set([65, 105, 256, 257, 264, 270, 1468]);

/** Where to compare trinkets: QE Live for healers, else Liquid Armory's page of the spec. */
export function trinketRankingUrl(spec: { id: number; className: string; name: string }): string {
  if (HEALERS.has(spec.id)) return 'https://www.questionablyepic.com/live/trinkets';
  return `https://liquidarmory.com/trinket-tracker?${new URLSearchParams({ wowClass: spec.className, wowSpec: spec.name })}`;
}

/** Right under the summary: trinkets weigh a lot; which ones the set wears and why; where to compare them. */
function TrinketNote({ result, spec, locked, lang }: { result: SolveResult; spec: SpecDef; locked: Partial<Record<Position, string>>; lang: Lang }) {
  const trinkets = (['trinket1', 'trinket2'] as const).filter((p) => result.picks[p]);
  if (trinkets.length === 0) return null;
  const meta = spec.trinketMeta;
  // Say "these are the meta ones" only when they are: each pick is in the meta or locked by the player.
  const fromMeta = !!meta && trinkets.every((p) => (meta.shares[result.picks[p]!.candidate.itemId] ?? 0) >= TRINKET_MIN_SHARE - 1e-9 || locked[p] !== undefined);
  return (
    <p className="banner info trinket-note" role="note" data-testid="trinket-note">
      <svg className="banner-icon" width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" strokeWidth="2" />
        <path d="M12 7v6M12 16.5v.5" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
      </svg>
      <span>
      <strong>{t('trinketNote', lang)}</strong>{' '}
      {fromMeta && <>{tf('trinketMetaNote', lang, { source: meta!.source === 'mythicstats' ? 'mythicstats.com' : 'murlok.io', date: meta!.date })}{' '}</>}
      {t('trinketLockNote', lang)}{' '}
      <a href={trinketRankingUrl(spec)} target="_blank" rel="noopener noreferrer">{tf('trinketRanking', lang, { spec: `${spec.name} ${spec.className}` })}</a>
      </span>
    </p>
  );
}

/** Which raid buffs the with-buffs numbers count. */
function RaidBuffsUsed({ inputs, data, lang }: { inputs: Inputs; data: SeasonData; lang: Lang }) {
  const names = data.buffs.filter((b) => b.kind === 'raid' && inputs.raidBuffs.includes(b.id)).map((b) => b.name);
  return <li>{names.length ? tf('raidBuffsUsed', lang, { list: names.join(', ') }) : t('raidBuffsNone', lang)}</li>;
}

/** The plain reason when it is known: a slot with nothing to wear, too few tier slots; else the general text. */
function infeasibleText(gaps: Gaps | null, inputs: Inputs, someIgnored: boolean, lang: Lang): string {
  const bag = inputs.mode === 'bag';
  if (gaps && gaps.slots.length > 0) {
    const slots = gaps.slots.map((p) => t(POS_KEY[p], lang)).join(', ');
    return [tf('infeasibleEmpty', lang, { slots }), ...(bag ? [t(someIgnored ? 'infeasibleEmptyBagIgnored' : 'infeasibleEmptyBag', lang)] : [])].join(' ');
  }
  if (gaps && inputs.requireSet && gaps.tierSlots < 4) return tf(bag ? 'infeasibleTierBag' : 'infeasibleTier', lang, { n: gaps.tierSlots });
  return t('bannerInfeasible', lang);
}

/** Items the season data does not know are from past seasons: one plain note, not a line each. */
function OldGearNote({ ignored, lang }: { ignored: IgnoredEntry[]; lang: Lang }) {
  const names = [...new Set(ignored.filter((i) => i.reason === 'unknown_item').map((i) => i.name))];
  if (names.length === 0) return null;
  return <p className="field-hint old-gear" data-testid="old-gear">{tf('oldGearNote', lang, { n: names.length, names: names.join(', ') })}</p>;
}

export function Results({ result, inputs, locked, lang, onChange, ignored, equippedAvgIlvl, data, profile = null, before = null, gaps = null }: ResultsProps) {
  const rows = POSITIONS.flatMap((pos) => { const pk = result.picks[pos]; return pk ? [{ pos, pk }] : []; });
  const hasSet = rows.length > 0;
  const weaker = hasSet && equippedAvgIlvl !== null && result.avgIlvl < equippedAvgIlvl - 1e-9;
  const spec = data?.specs.find((s) => s.id === inputs.specId);
  // In bag mode a stronger weapon of another kind may stay, so the note would not always be true.
  const weaponMeta = inputs.mode === 'wishlist' ? spec?.weaponMeta : undefined;
  const heroTop = data?.tracks?.find((tr) => tr.id === 'hero')?.ilvls.at(-1);
  /** What counts as "hit" per stat: 0.1 %, or 0.1 mastery point for Mistweaver (its sheet shows hundreds of %). */
  const unit = (st: Stat) => statUnit(st, spec?.masteryCoef ?? 1);
  return (
    <section className="panel results" aria-labelledby="results-title">
      <div className="results-head">
        <h2 id="results-title" tabIndex={-1}>{t('resultsTitle', lang)}</h2>
        {hasSet && inputs.mode === 'wishlist' && <CopyLink inputs={inputs} lang={lang} />}
      </div>
      {result.status === 'time_limit' && hasSet && <p className="banner warn" role="status">{t('bannerTimeLimit', lang)}</p>}
      {result.status === 'time_limit' && !hasSet && <p className="banner bad" role="alert">{t('bannerNoSetInTime', lang)}</p>}
      {result.status === 'infeasible' && <p className="banner bad" role="alert">{infeasibleText(gaps, inputs, ignored.length > 0, lang)}</p>}
      {weaker && (
        <p className="banner warn" role="status">
          {tf('bannerWeaker', lang, { set: result.avgIlvl.toFixed(1), current: equippedAvgIlvl!.toFixed(1) })}
        </p>
      )}

      {hasSet && (
        <>
          <Summary result={result} inputs={inputs} data={data} lang={lang} unit={unit} />
          {spec?.className && <TrinketNote result={result} spec={spec} locked={locked} lang={lang} />}
          <div className={`result-top${profile ? ' compared' : ''}`}>
            {data && <GearCompare profile={profile} result={result} data={data} mode={inputs.mode} lang={lang} equippedAvg={equippedAvgIlvl} />}
            <StatBars values={result.percents[inputs.column]} targets={inputs.targets} before={before} deviation={result.deviation} lang={lang} unit={unit} />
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
                {rows.map(({ pos, pk }) => <PickRow key={`${pos}:${pk.candidate.id}`} pos={pos} pk={pk} heroTop={heroTop} locks={locked} lang={lang} onChange={onChange} />)}
              </tbody>
            </table>
          </div>
          <p className="field-hint notes">
          {t('lockHint', lang)}{' '}{t('enchantNote', lang)}
          {weaponMeta && (<>{' '}
            <span>
              {tf('weaponMetaNote', lang, { source: weaponMeta.source === 'mythicstats' ? 'mythicstats.com' : 'murlok.io', date: weaponMeta.date })}
            </span></>
          )}
          </p>

          <ul className="result-facts">
            {inputs.column === 'withBuffs' && result.flask && <li>{t('flask', lang)}: {result.flask.name}</li>}
            {inputs.column === 'withBuffs' && result.food && <li>{t('food', lang)}: {result.food.name}</li>}
            {inputs.column === 'withBuffs' && result.oil && <li>{t('weaponOil', lang)}: {result.oil.name}</li>}
            {inputs.column === 'withBuffs' && data && <RaidBuffsUsed inputs={inputs} data={data} lang={lang} />}
            <li>{tf('catalystUsed', lang, { n: result.catalystUsed })}</li>
          </ul>

          {/* The bars above show the same numbers; the table stays for screen readers, which skip the bars. */}
          <div className="sr-only">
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
                      <td className="num">{typeof dev === 'number' ? <span className={devClass(dev, unit(s))}>{devText(dev, lang, unit(s))}</span> : '—'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {missedStats(result, 0.5, unit).length > 0 && (
            <p className="hint miss-hint" data-testid="miss-hint">
              {tf('missHint', lang, { list: missedStats(result, 0.5, unit).map(({ stat, dev }) => `${t(STAT_KEY[stat], lang)} ${fmtDev(dev)}%`).join(', ') })}
            </p>
          )}
        </>
      )}

      <OldGearNote ignored={ignored} lang={lang} />
      {ignored.some((i) => i.reason !== 'unknown_item') && (
        <>
          <h3 id="ignored-title">{t('ignoredTitle', lang)}</h3>
          <ul aria-labelledby="ignored-title" className="ignored">
            {ignored.filter((i) => i.reason !== 'unknown_item').map((i, n) => <li key={n}>{i.name} — {t(REASON_KEY[i.reason], lang)}</li>)}
          </ul>
        </>
      )}
    </section>
  );
}
