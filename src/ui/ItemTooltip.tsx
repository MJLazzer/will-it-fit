import { useLayoutEffect, useRef, useState } from 'react';
import { STATS, type Stat } from '../core/types';
import { t, tf, type Key, type Lang } from '../i18n';
import type { CompareCell } from './compare';
import { qualityText } from './theme';

const LONG: Record<Stat, Key> = { crit: 'statLongCrit', haste: 'statLongHaste', mastery: 'statLongMastery', vers: 'statLongVers' };
const SHORT: Record<Stat, Key> = { crit: 'statCrit', haste: 'statHaste', mastery: 'statMastery', vers: 'statVers' };
const signed = (n: number) => `${n < 0 ? '−' : '+'}${Math.abs(n)}`;

/** The lines of one item, as the game tooltip shows them, limited to what the data knows exactly. */
function ItemLines({ cell, slot, ownHigher, worn, lang }: { cell: CompareCell; slot: string; ownHigher?: number | null; worn?: boolean; lang: Lang }) {
  return (
    <>
      <div className="tip-name" style={{ color: qualityText(cell.quality) }}>{cell.name}</div>
      <div className="tip-ilvl">{tf('tipIlvl', lang, { n: cell.ilvl })}</div>
      {ownHigher != null && <div className="tip-muted">{tf('ownHigher', lang, { n: ownHigher })}</div>}
      <div className="tip-muted">{slot}{cell.source ? ` · ${cell.source}` : ''}</div>
      {cell.pastSeason && <div className="tip-old">⌛ {t('tipPastSeason', lang)}</div>}
      {cell.ascended && <div className="tip-muted">{t('tipAscended', lang)}</div>}
      {(cell.tier || cell.catalyzed) && (
        <div className="tip-flags">
          {cell.tier && <span className="tip-set">{t('tipSet', lang)}</span>}
          {cell.catalyzed && (worn ? <span className="tip-muted">{t('tipCatalysed', lang)}</span> : <span className="badge">{t('catalystBadge', lang)}</span>)}
        </div>
      )}
      {cell.crafted && <div className="tip-muted">{tf('craftWith', lang, { a: t(SHORT[cell.crafted[0]], lang), b: t(SHORT[cell.crafted[1]], lang) })}</div>}
      {cell.rating
        ? <ul className="tip-stats">{STATS.filter((s) => cell.rating![s] > 0).map((s) => <li key={s}>{signed(Math.round(cell.rating![s]))} {t(LONG[s], lang)}</li>)}</ul>
        : <div className="tip-muted">{t('tipNoStats', lang)}</div>}
      {cell.gems.map((g, i) => <div key={i} className="tip-gem">◆ {g}</div>)}
      {cell.enchant && <div className="tip-enchant">{tf('tipEnchant', lang, { name: cell.enchant })}</div>}
    </>
  );
}

interface Props {
  id: string; cell: CompareCell | null; slot: string; lang: Lang; ownHigher?: number | null;
  /** True on the now doll: the item is worn (a catalysed one is already done). */
  worn?: boolean;
  /** Target cells with an export: the worn item, for the comparison block. Undefined = no comparison. */
  now?: CompareCell | null;
}

/** Game-style item tooltip; on a target cell it also shows the worn item and the rating change of the swap. */
export function ItemTooltip({ id, cell, slot, lang, ownHigher, now, worn }: Props) {
  const compare = now !== undefined;
  const diff = compare && cell?.total && (now === null || now.total)
    ? STATS.map((s) => ({ s, d: Math.round(cell.total![s]) - Math.round(now?.total?.[s] ?? 0) })).filter((x) => x.d !== 0)
    : null;
  // Keep the whole tooltip on screen: measure once open and slide it back inside an 8 px margin.
  // An explicit left, not a transform: Chrome counts a transformed box at its old place and widens the page;
  // and a left works whichever side the tooltip is anchored to.
  const ref = useRef<HTMLDivElement>(null);
  const [left, setLeft] = useState<number | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const vw = document.documentElement.clientWidth;
    let dx = 0;
    if (r.right > vw - 8) dx = vw - 8 - r.right;
    if (r.left + dx < 8) dx = 8 - r.left;
    if (dx !== 0) setLeft(el.offsetLeft + Math.round(dx));
  }, []);
  return (
    <div id={id} ref={ref} role="tooltip" className="item-tip" style={left !== null ? { left, right: 'auto' } : undefined}>
      {cell ? <ItemLines cell={cell} slot={slot} ownHigher={ownHigher} worn={worn} lang={lang} /> : <div className="tip-muted">{slot}: {t('emptySlot', lang)}</div>}
      {compare && (
        <div className="tip-compare">
          <div className="tip-head">{t('dollNow', lang)}</div>
          {now ? <ItemLines cell={now} slot={slot} worn lang={lang} /> : <div className="tip-muted">{t('emptySlot', lang)}</div>}
          {diff && diff.length > 0 && (
            <>
              <div className="tip-head">{t('tipChange', lang)}</div>
              <ul className="tip-diff">
                {diff.map(({ s, d }) => <li key={s} className={d > 0 ? 'up' : 'down'}>{signed(d)} {t(LONG[s], lang)}</li>)}
              </ul>
            </>
          )}
        </div>
      )}
    </div>
  );
}
