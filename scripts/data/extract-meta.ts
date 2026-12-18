/**
 * Weapon meta: which kinds of weapon and off hand the season's top M+ players wear, per spec.
 * mythicstats.com (shares of the top M+ logs of the last two weeks) first, murlok.io (top 50 players) as the fallback.
 * Both pages link every item to Wowhead, so items are matched by id.
 */
import type { ItemDef, SpecDef, WeaponMeta } from '../../src/core/types';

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

/**
 * Shares per category over all players. Main hand: share of the main-hand row. Off hand: share within the off-hand row
 * (mythicstats counts that row among players who have an off hand) times the share of players whose off hand is free:
 * one-hander users, or everyone with Titan's Grip. So a 1% dual-wield minority of a two-hander spec stays about 1%.
 * Items not in the season data are skipped. Null when nothing matched.
 */
export function weaponMetaFrom(rows: MetaRows, items: ItemDef[], titansGrip: boolean, source: WeaponMeta['source'], date: string): WeaponMeta | null {
  const byId = new Map(items.map((i) => [i.id, i]));
  const shares = <K extends string>(list: MetaRow[], kind: (it: ItemDef) => K): Partial<Record<K, number>> => {
    const out: Partial<Record<K, number>> = {};
    let total = 0;
    for (const r of list) {
      const it = byId.get(r.id);
      if (!it) continue;
      out[kind(it)] = (out[kind(it)] ?? 0) + r.weight;
      total += r.weight;
    }
    for (const k of Object.keys(out) as K[]) out[k] = out[k]! / total;
    return out;
  };
  const mainHand = shares(rows.mainHand, (it) => (it.slot === 'two_hand' ? 'two_hand' : 'one_hand'));
  const offHand = shares(rows.offHand, (it) => (it.weaponType === 'shield' ? 'shield' : it.weaponType === 'held_in_off_hand' ? 'held' : 'weapon'));
  if (!Object.keys(mainHand).length && !Object.keys(offHand).length) return null;
  const free = titansGrip || !Object.keys(mainHand).length ? 1 : (mainHand.one_hand ?? 0);
  for (const k of Object.keys(offHand) as (keyof typeof offHand)[]) offHand[k] = offHand[k]! * free;
  return { source, date, mainHand, offHand };
}

const slug = (s: string) => s.toLowerCase().replace(/'/g, '').replace(/\s+/g, '-');

/** mythicstats and murlok pages of a spec, built from its class and spec names. */
export function metaUrls(spec: SpecDef): { mythicstats: string; murlok: string } {
  return {
    mythicstats: `https://mythicstats.com/spec/${slug(spec.name)}-${slug(spec.className)}`,
    murlok: `https://murlok.io/${slug(spec.className)}/${slug(spec.name)}/m+`,
  };
}

/** mythicstats first, murlok when that page fails or has no weapon rows; null (game rules only) when both fail. */
export async function fetchWeaponMeta(spec: SpecDef, items: ItemDef[], get: (url: string) => Promise<string>, date: string): Promise<WeaponMeta | null> {
  const urls = metaUrls(spec);
  const tries: [WeaponMeta['source'], string, (html: string) => MetaRows | null][] = [
    ['mythicstats', urls.mythicstats, parseMythicstats], ['murlok', urls.murlok, parseMurlok],
  ];
  for (const [source, url, parse] of tries) {
    try {
      const rows = parse(await get(url));
      const meta = rows && weaponMetaFrom(rows, items, spec.weapons.titansGrip, source, date);
      if (meta) return meta;
    } catch { /* try the next source */ }
  }
  return null;
}
