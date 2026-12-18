/**
 * Raidbots static data (no API key needed): which instance / encounter drops each item,
 * item names, class and spec restrictions, tier-token contents.
 * https://www.raidbots.com/static/data/live/{equippable-items,instances}.json
 * Fetched once per patch and cached; see docs/data-sources.md for the terms note.
 */
import { cachedText } from './cache';

export interface RbStat { id: number; alloc: number }
export interface RbItem {
  id: number; name: string; icon?: string; quality: number; itemClass: number; itemSubClass: number; inventoryType?: number;
  itemLevel: number; stats?: RbStat[]; uniqueEquipped?: boolean; specs?: number[]; allowableClasses?: number[];
  itemSetId?: number; itemLimit?: { category: number; quantity: number }; socketInfo?: { sockets: { type: string }[] };
  sources?: { instanceId: number; encounterId: number }[]; contains?: number[]; profession?: unknown; cosmetic?: boolean;
}
export interface RbInstance { id: number; name: string; type: string; encounters?: { id: number; name: string }[] }

const BASE = 'https://www.raidbots.com/static/data/live';

export async function loadRaidbots(): Promise<{ items: RbItem[]; instances: RbInstance[] }> {
  const items = JSON.parse(await cachedText('raidbots/equippable-items.json', `${BASE}/equippable-items.json`)) as RbItem[];
  const instances = JSON.parse(await cachedText('raidbots/instances.json', `${BASE}/instances.json`)) as RbInstance[];
  return { items, instances };
}
