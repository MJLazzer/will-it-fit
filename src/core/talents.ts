import type { SpecDef } from './types';

/**
 * Blizzard talent loadout export string decoder (serialization version 2).
 *
 * Primary sources:
 *  - Blizzard UI code Interface/AddOns/Blizzard_PlayerSpells/ClassTalents/Blizzard_ClassTalentImportExport.lua
 *    (ClassTalentImportExportMixin) and Interface/AddOns/Blizzard_SharedXMLBase/ExportUtil.lua
 *    (base64 table, 6 bits per character, values written least-significant bit first).
 *  - Open implementation that reads real in-game strings: SimulationCraft engine/player/player.cpp,
 *    `parse_traits_hash` (https://github.com/simulationcraft/simc/blob/midnight/engine/player/player.cpp),
 *    which hard-codes LOADOUT_SERIALIZATION_VERSION = 2 (still current for Midnight 12.1.x).
 *
 * Bit layout (stream is LSB-first, characters from "A-Za-z0-9+/", 6 bits each):
 *   header:  version (8 bits, must be 2) | specId (16) | treeHash (128, ignored; may be zero-filled)
 *   then for every node of the class tree (class + spec + hero + hero-selection nodes), in ascending node id:
 *     isSelected (1)
 *     if selected:
 *       isPurchased (1)            0 -> granted for free, rank 1
 *       if purchased:
 *         isPartiallyRanked (1)    1 -> ranksPurchased (6 bits); 0 -> max rank
 *         isChoiceNode (1)         1 -> choice index (2 bits): 0-based entry of the node
 *
 * Choice and tiered nodes follow SimC `parse_traits_hash`: a choice index picks `node[index]` (entries in trait-data
 * order; a granted node without index bits keeps entry 0); a tiered node's rank fills its entries in order, each up to
 * its own max rank.
 */

export class LoadoutError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'LoadoutError';
  }
}

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const SERIALIZATION_VERSION = 2;
const VERSION_BITS = 8;
const SPEC_BITS = 16;
const TREE_HASH_BITS = 128;
const RANK_BITS = 6;
const CHOICE_BITS = 2;

export function decodeLoadout(
  str: string,
  nodeOrder: number[],
  maxRanks: Record<number, number>,
): { specId: number; ranks: Record<number, number>; choices: Record<number, number> } {
  const s = str.trim();
  for (const ch of s) {
    if (!ALPHABET.includes(ch)) throw new LoadoutError(`Invalid character '${ch}' in loadout string`);
  }
  const totalBits = s.length * 6;
  if (totalBits < VERSION_BITS + SPEC_BITS + TREE_HASH_BITS) throw new LoadoutError('Loadout string is too short');

  let pos = 0;
  const read = (n: number): number => {
    if (pos + n > totalBits) throw new LoadoutError('Loadout string ended unexpectedly');
    let v = 0;
    for (let i = 0; i < n; i++, pos++) {
      const bit = (ALPHABET.indexOf(s[Math.floor(pos / 6)]) >> pos % 6) & 1;
      v += bit * 2 ** i;
    }
    return v;
  };

  const version = read(VERSION_BITS);
  if (version !== SERIALIZATION_VERSION) {
    throw new LoadoutError(`Unsupported loadout version ${version} (expected ${SERIALIZATION_VERSION})`);
  }
  const specId = read(SPEC_BITS);
  read(TREE_HASH_BITS);

  const ranks: Record<number, number> = {};
  const choices: Record<number, number> = {};
  for (const nodeId of nodeOrder) {
    if (!read(1)) continue; // not selected
    const max = maxRanks[nodeId];
    if (max === undefined) throw new LoadoutError(`Unknown talent node ${nodeId}`);
    let rank = max;
    if (!read(1)) {
      rank = 1; // granted, not purchased
    } else {
      if (read(1)) {
        rank = read(RANK_BITS);
        if (rank > max) throw new LoadoutError(`Node ${nodeId}: rank ${rank} exceeds max ${max}`);
      }
      if (read(1)) choices[nodeId] = read(CHOICE_BITS);
    }
    ranks[nodeId] = rank;
  }
  return { specId, ranks, choices };
}

/**
 * Effective ranks of the spec's stat talents, keyed by node id (the data has at most one stat entry per node).
 * Choice nodes count only when their entry was chosen; tiered nodes give the entry its share of the node rank.
 */
export function statTalentRanks(ranks: Record<number, number>, spec: SpecDef, choices: Record<number, number> = {}): Record<number, number> {
  const out: Record<number, number> = {};
  for (const t of spec.statTalents) {
    let r = ranks[t.nodeId] ?? 0;
    if (t.choiceIndex !== undefined && (choices[t.nodeId] ?? 0) !== t.choiceIndex) r = 0;
    if (t.tier) r = Math.max(0, Math.min(t.tier.max, r - t.tier.offset));
    if (r) out[t.nodeId] = r;
  }
  return out;
}
