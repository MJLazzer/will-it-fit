import type { Position, Slot, Stat } from './types';

/**
 * Parser for the text the SimulationCraft addon (`/simc`) produces.
 *
 * Format source: simulationcraft/simc-addon, core.lua `GetSimcProfile` / `GetBagItemStrings` and
 * extras.lua (`simcSlotNames`, `catalystCurrencies`). What the addon writes:
 *  - header comments, then `<class>="<name>"`, `level=`, `race=`, `spec=`, `talents=<loadout string>`;
 *  - equipped gear as `# <Name> (<ilvl>)` followed by `<slot>=,id=..,enchant_id=..,gem_id=a/b,bonus_id=a/b/c,...`;
 *  - `### Gear from Bags`: per item `#`, `# <Name> (<ilvl>)`, `# <slot>=,id=...` (the item line is commented out).
 *    Since patch 11.2 the character bank and the warband bank are scanned by the same loop and land in this
 *    one section (there is no separate bank header);
 *  - `### Weekly Reward Choices` ... `### End of Weekly Reward Choices` (Great Vault, not owned yet),
 *    `### Merchant items`, `### Linked gear`, `### Offspec Loadouts: <spec>` (all ignored);
 *  - `### Additional Character Info` with `# catalyst_currencies=<currencyId>:<qty>/...`, `# upgrade_currencies=`,
 *    and finally `# Checksum: <hex>`.
 */

export class SimcError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SimcError';
  }
}

export interface SimcItem {
  position: Position | 'bag';
  slot: Slot;
  itemId: number;
  /** Item level; 0 means unknown (no "# Name (ilvl)" comment in the export). */
  ilvl: number;
  name: string;
  bonusIds: number[];
  gemIds: number[];
  enchantId: number | null;
  /** The two secondary stats a crafter chose (`crafted_stats=a/b`); undefined when the line has none. */
  craftedStats?: [Stat, Stat];
  /**
   * `redirected_base_stats=<itemId>`: since patch 12.1 a catalysed item keeps the stats of the item put in; the addon
   * names that item here. Stat types and allocations come from it, everything else (slot, set, name) from `itemId`
   * (SimC `parsed_item_data_t::init`, engine/item/item.cpp).
   */
  statsFrom?: number;
}

export interface SimcProfile {
  className: string;
  specName: string;
  race: string;
  level: number;
  talents: string | null;
  equipped: SimcItem[];
  bags: SimcItem[];
  warnings: string[];
  /** Currency id -> quantity from `# catalyst_currencies=`; `{}` if the line is absent or empty. The season's id is in SeasonData.catalystCurrencyId. */
  catalystCurrencies: Record<number, number>;
}

const CLASSES = new Set([
  'warrior', 'paladin', 'hunter', 'rogue', 'priest', 'deathknight', 'shaman',
  'mage', 'warlock', 'monk', 'druid', 'demonhunter', 'evoker',
]);

const POSITIONS: Record<string, { position: Position; slot: Slot }> = {
  head: { position: 'head', slot: 'head' },
  neck: { position: 'neck', slot: 'neck' },
  shoulder: { position: 'shoulder', slot: 'shoulder' },
  back: { position: 'back', slot: 'back' },
  chest: { position: 'chest', slot: 'chest' },
  wrist: { position: 'wrist', slot: 'wrist' },
  hands: { position: 'hands', slot: 'hands' },
  waist: { position: 'waist', slot: 'waist' },
  legs: { position: 'legs', slot: 'legs' },
  feet: { position: 'feet', slot: 'feet' },
  finger1: { position: 'finger1', slot: 'finger' },
  finger2: { position: 'finger2', slot: 'finger' },
  trinket1: { position: 'trinket1', slot: 'trinket' },
  trinket2: { position: 'trinket2', slot: 'trinket' },
  // The addon cannot tell a two-hander from a one-hander; Task 7 resolves it from the item id.
  main_hand: { position: 'main_hand', slot: 'main_hand' },
  off_hand: { position: 'off_hand', slot: 'off_hand' },
};

/** Slots the addon writes that never matter for stats. Skipped silently. */
const IGNORED_SLOTS = new Set(['shirt', 'tabard', 'ammo']);

type Section = 'main' | 'bags' | 'skip';

/**
 * Blizzard ITEM_MOD ids (SimC engine/dbc/data_enums.hh, `translate_item_mod` in util.cpp) of the secondary stats.
 * The addon writes `crafted_stats=` from item-link pairs of type 29 and 30 (core.lua), as these ids.
 */
const ITEM_MOD_STAT: Record<number, Stat> = { 32: 'crit', 36: 'haste', 40: 'vers', 49: 'mastery' };

const craftedPair = (s: string | undefined): [Stat, Stat] | undefined => {
  const stats = nums(s).map((n) => ITEM_MOD_STAT[n]);
  return stats.length === 2 && stats.every(Boolean) && stats[0] !== stats[1] ? [stats[0], stats[1]] : undefined;
};

const nums = (s: string | undefined): number[] =>
  s ? s.split('/').map(Number).filter((n) => Number.isInteger(n) && n > 0) : [];

function parseItemLine(
  key: string,
  rest: string,
  mode: 'equipped' | 'bag',
  comment: { name: string; ilvl: number | null },
  warnings: string[],
): SimcItem | null {
  if (IGNORED_SLOTS.has(key)) return null;
  const pos = POSITIONS[key];
  if (!pos) {
    warnings.push(`Skipped item with unknown slot "${key}": ${rest.slice(0, 60)}`);
    return null;
  }
  const opts: Record<string, string> = {};
  for (const part of rest.split(',')) {
    const eq = part.indexOf('=');
    if (eq > 0) opts[part.slice(0, eq).trim()] = part.slice(eq + 1).trim();
  }
  const itemId = Number(opts.id);
  if (!Number.isInteger(itemId) || itemId <= 0) {
    warnings.push(`Skipped ${key} line without a valid item id`);
    return null;
  }
  if (comment.ilvl === null) warnings.push(`No item level found for item ${itemId} (${key}); using 0`);
  const enchant = Number(opts.enchant_id);
  const statsFrom = Number(opts.redirected_base_stats);
  return {
    position: mode === 'bag' ? 'bag' : pos.position,
    slot: pos.slot,
    itemId,
    ilvl: comment.ilvl ?? 0,
    name: comment.name,
    bonusIds: nums(opts.bonus_id),
    gemIds: nums(opts.gem_id),
    enchantId: Number.isInteger(enchant) && enchant > 0 ? enchant : null,
    ...(craftedPair(opts.crafted_stats) ? { craftedStats: craftedPair(opts.crafted_stats) } : {}),
    ...(Number.isInteger(statsFrom) && statsFrom > 0 ? { statsFrom } : {}),
  };
}

export function parseSimc(text: string): SimcProfile {
  const lines = text.replace(/^\uFEFF/, '').split(/\r\n|\r|\n/).map((l) => l.trim());

  const p: SimcProfile = {
    className: '', specName: '', race: '', level: 0, talents: null,
    equipped: [], bags: [], warnings: [], catalystCurrencies: {},
  };
  let classFound = false;
  let section: Section = 'main';
  let comment: { name: string; ilvl: number | null } = { name: '', ilvl: null };
  let haveComment = false;
  const resetComment = () => { comment = { name: '', ilvl: null }; haveComment = false; };

  for (const line of lines) {
    if (line === '' || line === '#') { resetComment(); continue; }

    if (line.startsWith('###')) {
      resetComment();
      // Character bank and warband bank are merged into "Gear from Bags" by the addon;
      // tolerate a bank-named gear header too. Everything else is not owned gear.
      section = /^###\s*gear from\b/i.test(line) ? 'bags' : /^###\s*additional character info/i.test(line) ? 'main' : 'skip';
      continue;
    }

    if (line.startsWith('#')) {
      const body = line.replace(/^#\s*/, '');
      const cc = /^catalyst_currencies=(.*)$/.exec(body);
      if (cc) {
        for (const entry of cc[1].split('/')) {
          const [id, qty] = entry.split(':').map(Number);
          if (Number.isInteger(id) && id > 0 && Number.isFinite(qty)) p.catalystCurrencies[id] = qty;
        }
        continue;
      }
      if (section === 'bags') {
        const it = /^([a-z_0-9]+)=,\s*id=/.exec(body);
        if (it) {
          const item = parseItemLine(it[1], body.slice(body.indexOf(',') + 1), 'bag', comment, p.warnings);
          if (item) p.bags.push(item);
          resetComment();
          continue;
        }
      }
      // Descriptive comment, probably "<Name> (<ilvl>)". Prefer one with an ilvl.
      const m = /^(.*?)\s*\((\d+)\)$/.exec(body);
      if (m) { comment = { name: m[1], ilvl: Number(m[2]) }; haveComment = true; }
      else if (!haveComment || comment.ilvl === null) { comment = { name: body, ilvl: null }; haveComment = true; }
      continue;
    }

    // Uncommented lines.
    const eq = line.indexOf('=');
    if (eq < 0) { resetComment(); continue; }
    const key = line.slice(0, eq).trim().toLowerCase();
    const value = line.slice(eq + 1).trim();

    if (section === 'skip') { resetComment(); continue; }

    if (CLASSES.has(key)) {
      if (!classFound) { classFound = true; p.className = key; }
    } else if (key === 'spec') p.specName = value;
    else if (key === 'race') p.race = value;
    else if (key === 'level') p.level = Number(value) || 0;
    else if (key === 'talents') { if (p.talents === null && value) p.talents = value; }
    else if (/^[a-z_0-9]+$/.test(key) && /^,\s*id=/.test(value)) {
      const item = parseItemLine(key, value, 'equipped', comment, p.warnings);
      if (item) p.equipped.push(item);
    }
    resetComment();
  }

  if (!classFound) throw new SimcError('No class line found. Paste the full text from the SimulationCraft addon (/simc).');
  return p;
}
