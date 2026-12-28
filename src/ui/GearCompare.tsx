import { useEffect, useId, useRef, useState } from 'react';
import { t, tf, type Key, type Lang } from '../i18n';
import { ItemTooltip } from './ItemTooltip';
import type { SimcProfile } from '../core/simc';
import type { Position, SeasonData } from '../core/types';
import type { SolveResult } from '../solver/model';
import { compareGear, DOLL_ORDER, pickCell, type CompareCell, type CompareStatus, type SlotCompare } from './compare';
import { ItemIcon } from './ItemIcon';
import { POS_KEY } from './Results';
import type { Inputs } from './state';

const STATUS_KEY: Record<CompareStatus, Key> = { keep: 'statusKeep', upgrade: 'statusUpgrade', catalyse: 'statusCatalyse', replace: 'statusReplace' };
const MARK: Record<CompareStatus, string> = { keep: '', upgrade: 'upg', catalyse: 'cat', replace: 'rep' };
const LEFT: Position[] = ['head', 'neck', 'shoulder', 'back', 'chest', 'wrist'];
const RIGHT: Position[] = ['hands', 'waist', 'legs', 'feet', 'finger1', 'finger2', 'trinket1', 'trinket2'];
const WEAPONS: Position[] = ['main_hand', 'off_hand'];

interface Props { profile: SimcProfile | null; result: SolveResult; data: SeasonData; mode: Inputs['mode']; lang: Lang; equippedAvg: number | null; }

const cellText = (c: CompareCell | null, lang: Lang) => (c
  ? `${c.name} ${c.ilvl}${c.craftedItem ? `, ${t('craftedLabel', lang)}` : ''}${c.pastSeason ? `, ${t('pastSeasonBadge', lang)}` : ''}`
  : t('emptySlot', lang));

function Cell({ row, side, compared, lang }: { row: SlotCompare; side: 'now' | 'next'; compared: boolean; lang: Lang }) {
  const tipId = useId();
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  // The pointer that started the current press: a button gets focus on pointerdown, before its click.
  const pressedBy = useRef<string | null>(null);
  // A tap elsewhere closes the tooltip (a tapped button is not always focused, so blur alone is not enough).
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!wrap.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [open]);
  const c = row[side];
  const changed = compared && row.status !== 'keep';
  const mark = side === 'next' && changed ? MARK[row.status] : '';
  const cls = ['cell', mark, side === 'now' && changed ? 'dim' : '', c?.pastSeason ? 'old' : ''].filter(Boolean).join(' ');
  const slot = t(POS_KEY[row.pos], lang);
  const body = (
    <>
      {c ? <ItemIcon icon={c.icon} quality={c.quality} /> : <span className="item-icon placeholder empty" aria-hidden="true" />}
      {c && <span className="il" aria-hidden="true">{c.ilvl}</span>}
      {c?.craftedItem && <span className="craft-mark" aria-hidden="true" title={t('craftedBadge', lang)}>⚒</span>}
      {c?.pastSeason && <span className="old-mark" aria-hidden="true" title={t('pastSeasonBadge', lang)}>⌛</span>}
      {mark && <span className="dot" aria-hidden="true" />}
    </>
  );
  const tip = open && (
    <ItemTooltip id={tipId} cell={c} slot={slot} lang={lang}
      {...(side === 'next' ? { ownHigher: row.ownHigher, ...(compared ? { now: row.now } : {}) } : { worn: true })} />
  );
  // Hover opens for a mouse only: a tap would fire enter and then click, opening and closing at once.
  const hover = {
    onPointerEnter: (e: React.PointerEvent) => { if (e.pointerType !== 'touch') setOpen(true); },
    onPointerLeave: (e: React.PointerEvent) => { if (e.pointerType !== 'touch') setOpen(false); },
  };
  if (side === 'now') {
    // The now doll is hidden from assistive tech; its items are in the target cells' labels and tooltips.
    return <div className="cell-wrap" ref={wrap} {...hover}><span className={cls} data-pos={row.pos}>{body}</span>{tip}</div>;
  }
  const label = compared
    ? `${slot}: ${cellText(row.now, lang)} → ${cellText(row.next, lang)}, ${t(STATUS_KEY[row.status], lang)}`
    : `${slot}: ${cellText(row.next, lang)}`;
  return (
    <div className="cell-wrap" ref={wrap} {...hover}>
      <button type="button" className={cls} data-pos={row.pos} aria-label={label} aria-describedby={open ? tipId : undefined}
        onPointerDown={(e) => { pressedBy.current = e.pointerType || 'mouse'; }}
        // Focus opens only from the keyboard; a press is handled by its click.
        onFocus={() => { if (pressedBy.current === null) setOpen(true); }}
        onBlur={() => setOpen(false)}
        // Mouse: hover already opened it, a click keeps it. Touch, pen, keyboard Enter: toggle.
        onClick={() => { const by = pressedBy.current; pressedBy.current = null; setOpen((o) => (by === 'mouse' ? true : !o)); }}
        onKeyDown={(e) => { if (e.key === 'Escape') setOpen(false); }}>
        {body}
      </button>
      {tip}
    </div>
  );
}

function Doll({ rows, side, compared, title, avg, lang }: { rows: SlotCompare[]; side: 'now' | 'next'; compared: boolean; title: string; avg: number | null; lang: Lang }) {
  const by = new Map(rows.map((r) => [r.pos, r]));
  const col = (ps: Position[]) => ps.flatMap((p) => { const r = by.get(p); return r ? [<Cell key={p} row={r} side={side} compared={compared} lang={lang} />] : []; });
  return (
    <div className="doll" {...(side === 'now' ? { 'aria-hidden': true } : {})}>
      <div className="doll-title">{title}</div>
      <div className="doll-grid">
        <div className="doll-col">{col(LEFT)}</div>
        <div className="doll-mid">{avg !== null && tf('dollAvg', lang, { n: avg.toFixed(1) })}</div>
        <div className="doll-col">{col(RIGHT)}</div>
      </div>
      <div className="doll-weapons">{col(WEAPONS)}</div>
    </div>
  );
}

/** "Now on you" → "Target" paper dolls; only the target without an export. */
export function GearCompare({ profile, result, data, mode, lang, equippedAvg }: Props) {
  const rows: SlotCompare[] = profile
    ? compareGear(profile, result, data, mode)
    : DOLL_ORDER.filter((p) => p !== 'off_hand' || result.picks[p]).map((pos) => {
      return { pos, now: null, next: pickCell(result.picks[pos]), status: 'keep', ownHigher: null };
    });
  const compared = profile !== null;
  return (
    <div className="gear-compare">
      <h3>{t(compared ? 'compareTitle' : 'setTitle', lang)}</h3>
      <div className="dolls">
        {compared && <>
          <Doll rows={rows} side="now" compared title={t('dollNow', lang)} avg={equippedAvg} lang={lang} />
          <div className="doll-arrow" aria-hidden="true">➜</div>
        </>}
        <Doll rows={rows} side="next" compared={compared} title={t('dollTarget', lang)} avg={result.avgIlvl} lang={lang} />
      </div>
      {compared ? (
        <p className="doll-legend" aria-hidden="true">
          <span><i className="dot rep" />{t('statusReplace', lang)}</span><span><i className="dot upg" />{t('statusUpgrade', lang)}</span>
          <span><i className="dot cat" />{t('statusCatalyse', lang)}</span><span><i className="dot none" />{t('statusKeep', lang)}</span>
          {rows.some((r) => r.now?.pastSeason || r.next?.pastSeason) && <span><i className="old-key">⌛</i>{t('pastSeasonBadge', lang)}</span>}
        </p>
      ) : <p className="field-hint">{t('compareHint', lang)}</p>}
    </div>
  );
}
