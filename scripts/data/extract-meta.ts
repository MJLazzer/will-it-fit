/**
 * Weapon meta: which kinds of weapon and off hand the season's top M+ players wear, per spec.
 * mythicstats.com (shares of the top M+ logs of the last two weeks) first, murlok.io (top 50 players) as the fallback.
 * Both pages link every item to Wowhead, so items are matched by id.
 */
import type { ItemDef, WeaponMeta } from '../../src/core/types';

export interface MetaRow { id: number; weight: number }
export interface MetaRows { mainHand: MetaRow[]; offHand: MetaRow[] }

const rowsOrNull = (r: MetaRows): MetaRows | null => (r.mainHand.length || r.offHand.length ? r : null);

/** The HTML between `start` and the next `end` match (or the end of the page); '' when `start` is missing. */
function section(html: string, start: RegExp, end: RegExp): string {
  const m = start.exec(html);
  if (!m) return '';
  const rest = html.slice(m.index + m[0].length);
  const e = end.exec(rest);
  return e ? rest.slice(0, e.index) : rest;
}

/** mythicstats.com/spec/<spec>-<class>: boxes `id="main-hand"` / `id="off-hand"`, each row an item link and `NN.N%`. */
export function parseMythicstats(html: string): MetaRows | null {
  const rows = (id: string): MetaRow[] => {
    const box = section(html, new RegExp(`id="${id}"`), /class="bg-frost/);
    return [...box.matchAll(/item=(\d+)[^>]*>[^<]*<\/a>\s*<span[^>]*>\s*([\d.]+)%/g)].map((m) => ({ id: Number(m[1]), weight: Number(m[2]) / 100 }));
  };
  return rowsOrNull({ mainHand: rows('main-hand'), offHand: rows('off-hand') });
}

/** murlok.io/<class>/<spec>/m+: lists under `<h3>Main Hand</h3>` / `<h3>Off Hand</h3>`, each an item link and a player count. */
export function parseMurlok(html: string): MetaRows | null {
  const rows = (title: string): MetaRow[] => {
    const list = section(html, new RegExp(`<h3>${title}</h3>`), /<h3>/);
    return [...list.matchAll(/item=(\d+)"[\s\S]*?<\/svg>\s*(\d+)/g)].map((m) => ({ id: Number(m[1]), weight: Number(m[2]) }));
  };
  return rowsOrNull({ mainHand: rows('Main Hand'), offHand: rows('Off Hand') });
}

/** Shares per category, each hand normalised to 1; items not in the season data are skipped. Null when nothing matched. */
export function weaponMetaFrom(rows: MetaRows, items: ItemDef[], source: WeaponMeta['source'], date: string): WeaponMeta | null {
  const byId = new Map(items.map((i) => [i.id, i]));
  const tally = <K extends string>(list: MetaRow[], kind: (it: ItemDef) => K): Partial<Record<K, number>> => {
    const out: Partial<Record<K, number>> = {};
    let total = 0;
    for (const r of list) {
      const it = byId.get(r.id);
      if (!it) continue;
      const k = kind(it);
      out[k] = (out[k] ?? 0) + r.weight;
      total += r.weight;
    }
    for (const k of Object.keys(out) as K[]) out[k] = out[k]! / total;
    return out;
  };
  const mainHand = tally(rows.mainHand, (it) => (it.slot === 'two_hand' ? 'two_hand' : 'one_hand'));
  const offHand = tally(rows.offHand, (it) => (it.weaponType === 'shield' ? 'shield' : it.weaponType === 'held_in_off_hand' ? 'held' : 'weapon'));
  if (!Object.keys(mainHand).length && !Object.keys(offHand).length) return null;
  return { source, date, mainHand, offHand };
}
