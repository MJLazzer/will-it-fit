import { wornStatPair } from '../core/candidates';
import type { SimcItem, SimcProfile } from '../core/simc';
import type { Position, SeasonData, Stat } from '../core/types';
import type { Candidate, SolveResult } from '../solver/model';
import type { Inputs } from './state';

export type CompareStatus = 'keep' | 'upgrade' | 'catalyse' | 'replace';
export interface CompareCell { name: string; icon: string; quality: number; ilvl: number; }
export interface SlotCompare { pos: Position; now: CompareCell | null; next: CompareCell | null; status: CompareStatus; ownHigher: number | null; }

/** Paper-doll order: left column, right column, then the weapons. */
export const DOLL_ORDER: Position[] = ['head', 'neck', 'shoulder', 'back', 'chest', 'wrist', 'hands', 'waist', 'legs', 'feet',
  'finger1', 'finger2', 'trinket1', 'trinket2', 'main_hand', 'off_hand'];
const PAIRS: Position[][] = [['finger1', 'finger2'], ['trinket1', 'trinket2']];

interface Worn { item: SimcItem; index: number; }
const samePair = (a: [Stat, Stat] | null, b: [Stat, Stat] | undefined) =>
  b === undefined || (a !== null && [...a].sort().join() === [...b].sort().join());

/** Status of wearing `w` now and `c` in the result; 'replace' when they are not the same physical item. */
function status(w: Worn, c: Candidate, data: SeasonData, mode: Inputs['mode']): { status: CompareStatus; ownHigher: number | null } {
  const replace = { status: 'replace' as const, ownHigher: null };
  // A catalysed piece is the item it was made from (`redirected_base_stats`), already catalysed.
  const wornCat = w.item.statsFrom !== undefined;
  if (mode === 'bag') {
    if (c.id.replace(/~cat$/, '') !== `b:${w.index}`) return replace;
    return { status: c.catalyzed && !wornCat ? 'catalyse' : 'keep', ownHigher: null };
  }
  if ((w.item.statsFrom ?? w.item.itemId) !== c.itemId || !samePair(wornStatPair(w.item, data), c.craftedStats)) return replace;
  if (c.catalyzed && !wornCat) return { status: 'catalyse', ownHigher: null };
  if (!c.catalyzed && wornCat) return replace;
  if (c.ilvl > w.item.ilvl) return { status: 'upgrade', ownHigher: null };
  return { status: 'keep', ownHigher: w.item.ilvl > c.ilvl ? w.item.ilvl : null };
}

function nowCell(w: Worn | undefined, data: SeasonData): CompareCell | null {
  if (!w) return null;
  const def = data.items.find((i) => i.id === w.item.itemId);
  return { name: w.item.name || def?.name || `#${w.item.itemId}`, icon: def?.icon ?? '', quality: def?.quality ?? 1, ilvl: w.item.ilvl };
}
const nextCell = (c: Candidate | undefined): CompareCell | null => (c ? { name: c.name, icon: c.icon, quality: c.quality, ilvl: c.ilvl } : null);

/** Per-slot comparison of the export's equipped gear with the result, in doll order. Ring and trinket pairs are matched first. */
export function compareGear(profile: SimcProfile, result: SolveResult, data: SeasonData, mode: Inputs['mode']): SlotCompare[] {
  const wornAt: Partial<Record<Position, Worn>> = {};
  profile.equipped.forEach((item, index) => { if (item.position !== 'bag') wornAt[item.position] = { item, index }; });
  const pick = (pos: Position) => result.picks[pos]?.candidate;
  const rows = new Map<Position, SlotCompare>();
  const row = (pos: Position, w: Worn | undefined): SlotCompare => {
    const c = pick(pos);
    const s = w && c ? status(w, c, data, mode) : { status: (w || c ? 'replace' : 'keep') as CompareStatus, ownHigher: null };
    return { pos, now: nowCell(w, data), next: nextCell(c), ...s };
  };
  for (const group of PAIRS) {
    const free = group.map((p) => wornAt[p]).filter((w): w is Worn => w !== undefined);
    const open: Position[] = [];
    for (const pos of group) {
      const c = pick(pos);
      const i = c ? free.findIndex((w) => status(w, c, data, mode).status !== 'replace') : -1;
      if (i >= 0) rows.set(pos, row(pos, free.splice(i, 1)[0])); else open.push(pos);
    }
    open.forEach((pos) => rows.set(pos, row(pos, free.shift())));
  }
  for (const pos of DOLL_ORDER) if (!rows.has(pos)) rows.set(pos, row(pos, wornAt[pos]));
  return DOLL_ORDER.filter((pos) => pos !== 'off_hand' || rows.get(pos)!.now || rows.get(pos)!.next).map((pos) => rows.get(pos)!);
}
