import { STATS } from '../core/types';
import type { SeasonData, Slot } from '../core/types';

export type ValidationResult = { ok: true; data: SeasonData } | { ok: false; errors: string[] };

const SLOTS: readonly Slot[] = ['head', 'neck', 'shoulder', 'back', 'chest', 'wrist', 'hands', 'waist', 'legs', 'feet', 'finger', 'trinket', 'main_hand', 'off_hand', 'two_hand'];
const ARMOR = ['cloth', 'leather', 'mail', 'plate'];
const PRIMARY = ['str', 'agi', 'int'];
const SOURCE_KINDS = ['raid', 'dungeon', 'delve', 'crafted', 'pvp', 'other'];
const BUFF_KINDS = ['flask', 'food', 'oil', 'raid'];
const CR_KINDS = ['armor', 'jewelry', 'trinket', 'weapon'];
// The catalyst never accepts these (spec §5).
const NON_CATALYST: readonly Slot[] = ['neck', 'finger', 'trinket'];

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isInt = (v: unknown): v is number => Number.isInteger(v);
const isStr = (v: unknown): v is string => typeof v === 'string' && v.length > 0;
const isSlot = (v: unknown): v is Slot => typeof v === 'string' && (SLOTS as readonly string[]).includes(v);

/** Hand-written structural checks for SeasonData. Never throws. */
export function validateSeasonData(d: unknown): ValidationResult {
  const errors: string[] = [];
  const err = (m: string) => errors.push(m);

  if (!isObj(d)) return { ok: false, errors: ['season data is not an object'] };

  const statVec = (v: unknown, where: string, full: boolean) => {
    if (!isObj(v)) return err(`${where}: not an object`);
    for (const k of Object.keys(v)) {
      if (!(STATS as string[]).includes(k)) err(`${where}: unknown stat "${k}"`);
      else if (!isNum(v[k])) err(`${where}.${k}: not a number`);
    }
    if (full) for (const s of STATS) if (!isNum(v[s])) err(`${where}.${s}: missing`);
  };
  const arr = (v: unknown, where: string): unknown[] => {
    if (!Array.isArray(v)) { err(`${where}: not an array`); return []; }
    return v;
  };
  const slotList = (v: unknown, where: string) => {
    for (const s of arr(v, where)) if (!isSlot(s)) err(`${where}: unknown slot "${String(s)}"`);
  };

  // meta
  const meta = d.meta;
  if (!isObj(meta)) err('meta: missing');
  else {
    if (!isStr(meta.season)) err('meta.season: missing');
    if (!isStr(meta.patch)) err('meta.patch: missing');
    if (!isStr(meta.generatedAt) || Number.isNaN(Date.parse(meta.generatedAt))) err('meta.generatedAt: not an ISO date');
    if (!isInt(meta.maxLevel) || meta.maxLevel <= 0) err('meta.maxLevel: not a positive integer');
  }

  // Every list the planner needs must have entries: an empty one means a source or extractor broke.
  for (const k of ['items', 'tracks', 'specs', 'races', 'buffs', 'gems', 'enchants'] as const) {
    if (Array.isArray(d[k]) && (d[k] as unknown[]).length === 0) err(`${k}: empty`);
  }

  // items
  const ids = new Set<number>();
  for (const [i, it] of arr(d.items, 'items').entries()) {
    if (!isObj(it)) { err(`items[${i}]: not an object`); continue; }
    const w = `item ${isInt(it.id) ? it.id : `#${i}`}`;
    if (!isInt(it.id)) err(`${w}: id not an integer`);
    else if (ids.has(it.id)) err(`${w}: duplicate id`);
    else ids.add(it.id);
    if (!isStr(it.name)) err(`${w}: name missing`);
    if (typeof it.icon !== 'string') err(`${w}: icon not a string`);
    if (!isInt(it.quality) || it.quality < 0 || it.quality > 8) err(`${w}: bad quality`);
    if (!isSlot(it.slot)) err(`${w}: unknown slot "${String(it.slot)}"`);
    if (it.armorType !== null && !ARMOR.includes(it.armorType as string)) err(`${w}: bad armorType`);
    if (it.weaponType !== null && !isStr(it.weaponType)) err(`${w}: bad weaponType`);
    for (const p of arr(it.primaryStats, `${w}.primaryStats`)) if (!PRIMARY.includes(p as string)) err(`${w}: bad primary stat "${String(p)}"`);
    statVec(it.alloc, `${w}.alloc`, false);
    if (!isInt(it.sockets) || it.sockets < 0) err(`${w}: bad sockets`);
    if (it.uniqueGroup !== null && !isStr(it.uniqueGroup)) err(`${w}: bad uniqueGroup`);
    if (typeof it.embellished !== 'boolean') err(`${w}: embellished not boolean`);
    if (it.tierSetId !== null && !isInt(it.tierSetId)) err(`${w}: bad tierSetId`);
    if (typeof it.crafted !== 'boolean') err(`${w}: crafted not boolean`);
    if (it.specIds !== null && !(Array.isArray(it.specIds) && it.specIds.length > 0 && it.specIds.every(isInt))) err(`${w}: specIds must be null or non-empty integers`);
    if (typeof it.mainHandOnly !== 'boolean') err(`${w}: mainHandOnly not boolean`);
    else if (it.mainHandOnly && it.slot !== 'main_hand') err(`${w}: mainHandOnly on a ${String(it.slot)} item`);
    if (it.randomAlloc !== undefined && !(Array.isArray(it.randomAlloc) && it.randomAlloc.length === 2 && it.randomAlloc.every((a) => isInt(a) && a > 0))) err(`${w}: bad randomAlloc`);
    // An empty list is allowed: export-only items (catalyst off-pieces, random-stat drops) are never wishlist candidates.
    const srcs = arr(it.sources, `${w}.sources`);
    if (it.pastSeason !== undefined && (it.pastSeason !== true || srcs.length > 0)) err(`${w}: pastSeason must be true and have no sources`);
    if (it.randomAlloc !== undefined && srcs.length > 0) err(`${w}: randomAlloc item must have no sources (its stats are not plannable)`);
    for (const s of srcs) {
      if (!isObj(s)) { err(`${w}: source not an object`); continue; }
      if (!SOURCE_KINDS.includes(s.kind as string)) err(`${w}: bad source kind "${String(s.kind)}"`);
      if (!isStr(s.name)) err(`${w}: source name missing`);
      if (s.boss !== undefined && !isStr(s.boss)) err(`${w}: bad source boss`);
      if (!isInt(s.maxIlvl)) err(`${w}: source maxIlvl not an integer`);
      if (s.vaultIlvl !== undefined && !isInt(s.vaultIlvl)) err(`${w}: source vaultIlvl not an integer`);
    }
  }

  // tracks
  for (const [i, t] of arr(d.tracks, 'tracks').entries()) {
    if (!isObj(t) || !isStr(t.id) || !isStr(t.name)) { err(`tracks[${i}]: bad id/name`); continue; }
    const lv = arr(t.ilvls, `track ${t.id}.ilvls`);
    if (lv.length === 0 || !lv.every(isInt)) err(`track ${t.id}: ilvls must be non-empty integers`);
    else if (lv.some((x, j) => j > 0 && (x as number) <= (lv[j - 1] as number))) err(`track ${t.id}: ilvls not ascending`);
  }

  // scaling
  const sc = d.scaling;
  if (!isObj(sc) || !isObj(sc.budget) || !isObj(sc.crMultiplier) || !isObj(sc.slotBudgetKey)) err('scaling: missing budget/crMultiplier/slotBudgetKey');
  else {
    const budgetRows = Object.entries(sc.budget);
    if (budgetRows.length === 0) err('scaling.budget: empty');
    for (const [lvl, row] of budgetRows) {
      if (!isInt(Number(lvl))) err(`scaling.budget: bad ilvl key "${lvl}"`);
      if (!isObj(row) || !Object.values(row).every(isNum)) err(`scaling.budget[${lvl}]: bad row`);
    }
    for (const [lvl, row] of Object.entries(sc.crMultiplier)) {
      if (!isObj(row) || !CR_KINDS.every((k) => isNum(row[k]))) err(`scaling.crMultiplier[${lvl}]: needs ${CR_KINDS.join('/')}`);
    }
    const firstRow = budgetRows[0]?.[1];
    for (const s of SLOTS) {
      const key = sc.slotBudgetKey[s];
      if (!isStr(key)) err(`scaling.slotBudgetKey.${s}: missing`);
      else if (isObj(firstRow) && !(key in firstRow)) err(`scaling.slotBudgetKey.${s}: column "${key}" not in budget`);
    }
  }

  statVec(d.ratingPerPct, 'ratingPerPct', true);
  if (isObj(d.ratingPerPct) && !STATS.every((s) => (d.ratingPerPct as Obj)[s] as number > 0)) err('ratingPerPct: values must be > 0');

  // dr: sorted strictly ascending by fromPct, penalties in [0, 1)
  const dr = arr(d.dr, 'dr');
  if (dr.length === 0) err('dr: empty');
  dr.forEach((b, i) => {
    if (!isObj(b) || !isNum(b.fromPct) || !isNum(b.penalty) || b.penalty < 0 || b.penalty >= 1) err(`dr[${i}]: bad bracket`);
    else if (i > 0 && isObj(dr[i - 1]) && b.fromPct <= ((dr[i - 1] as Obj).fromPct as number)) err(`dr: not sorted by fromPct at index ${i}`);
  });

  // specs
  for (const [i, s] of arr(d.specs, 'specs').entries()) {
    if (!isObj(s)) { err(`specs[${i}]: not an object`); continue; }
    const w = `spec ${isInt(s.id) ? s.id : `#${i}`}`;
    if (!isInt(s.id) || !isInt(s.classId)) err(`${w}: id/classId not integers`);
    if (!isStr(s.className) || !isStr(s.name)) err(`${w}: names missing`);
    if (!ARMOR.includes(s.armorType as string)) err(`${w}: bad armorType`);
    if (!PRIMARY.includes(s.primaryStat as string)) err(`${w}: bad primaryStat`);
    statVec(s.basePct, `${w}.basePct`, true);
    if (!isNum(s.masteryCoef) || s.masteryCoef <= 0) err(`${w}: bad masteryCoef`);
    statVec(s.passivePct, `${w}.passivePct`, false);
    statVec(s.passiveRatingMult, `${w}.passiveRatingMult`, false);
    const wp = s.weapons;
    if (!isObj(wp) || typeof wp.twoHand !== 'boolean' || typeof wp.dualWield !== 'boolean' || typeof wp.titansGrip !== 'boolean'
      || !Array.isArray(wp.offHandTypes) || !Array.isArray(wp.mainHandTypes)) err(`${w}: bad weapons`);
    for (const [j, t] of arr(s.statTalents, `${w}.statTalents`).entries()) {
      if (!isObj(t) || !isInt(t.nodeId)) { err(`${w}.statTalents[${j}]: bad nodeId`); continue; }
      statVec(t.perRankPct, `${w}.statTalents[${j}].perRankPct`, false);
      if (t.perRankRatingMult !== undefined) statVec(t.perRankRatingMult, `${w}.statTalents[${j}].perRankRatingMult`, false);
      if (t.choiceIndex !== undefined && !(isInt(t.choiceIndex) && t.choiceIndex >= 0 && t.choiceIndex <= 3)) err(`${w}.statTalents[${j}]: bad choiceIndex`);
      if (t.tier !== undefined && !(isObj(t.tier) && isInt(t.tier.offset) && t.tier.offset >= 0 && isInt(t.tier.max) && t.tier.max >= 1)) err(`${w}.statTalents[${j}]: bad tier`);
    }
  }

  for (const [i, r] of arr(d.races, 'races').entries()) {
    if (!isObj(r) || !isStr(r.id) || !isStr(r.name)) { err(`races[${i}]: bad id/name`); continue; }
    statVec(r.pct, `race ${r.id}.pct`, false);
    if (r.timeOfDay !== undefined) {
      if (!isObj(r.timeOfDay)) err(`race ${r.id}.timeOfDay: not an object`);
      else for (const k of ['night', 'day'] as const) statVec(r.timeOfDay[k], `race ${r.id}.timeOfDay.${k}`, false);
    }
    statVec(r.ratingFlat, `race ${r.id}.ratingFlat`, false);
    statVec(r.ratingMult, `race ${r.id}.ratingMult`, false);
    if (r.classIds !== undefined && (!Array.isArray(r.classIds) || r.classIds.length === 0 || !r.classIds.every((c) => isInt(c) && (c as number) > 0))) {
      err(`race ${r.id}.classIds: not a non-empty list of class ids`);
    }
  }

  for (const [i, b] of arr(d.buffs, 'buffs').entries()) {
    if (!isObj(b) || !isInt(b.id) || !isStr(b.name) || !BUFF_KINDS.includes(b.kind as string)) { err(`buffs[${i}]: bad id/name/kind`); continue; }
    statVec(b.rating, `buff ${b.id}.rating`, false);
    statVec(b.pct, `buff ${b.id}.pct`, false);
  }

  for (const [i, g] of arr(d.gems, 'gems').entries()) {
    if (!isObj(g) || !isInt(g.id) || !isStr(g.name)) { err(`gems[${i}]: bad id/name`); continue; }
    statVec(g.rating, `gem ${g.id}.rating`, false);
    if (g.uniqueLimit !== null && (!isInt(g.uniqueLimit) || g.uniqueLimit < 1)) err(`gem ${g.id}: bad uniqueLimit`);
  }

  for (const [i, e] of arr(d.enchants, 'enchants').entries()) {
    if (!isObj(e) || !isInt(e.id) || !isStr(e.name)) { err(`enchants[${i}]: bad id/name`); continue; }
    if (!isSlot(e.slot)) err(`enchant ${e.id}: unknown slot "${String(e.slot)}"`);
    statVec(e.rating, `enchant ${e.id}.rating`, false);
  }

  // catalyst
  const cat = d.catalyst;
  if (!isObj(cat)) err('catalyst: missing');
  else {
    for (const key of ['tierSlots', 'offpieceSlots'] as const) {
      slotList(cat[key], `catalyst.${key}`);
      for (const s of arr(cat[key], `catalyst.${key}`)) if (NON_CATALYST.includes(s as Slot)) err(`catalyst.${key}: catalyst never accepts "${String(s)}"`);
    }
    if (!isObj(cat.byClass)) err('catalyst.byClass: missing');
    else for (const [cls, slots] of Object.entries(cat.byClass)) {
      if (!isInt(Number(cls)) || !isObj(slots)) { err(`catalyst.byClass[${cls}]: bad`); continue; }
      for (const [slot, e] of Object.entries(slots)) {
        const w = `catalyst.byClass[${cls}].${slot}`;
        if (!isSlot(slot) || NON_CATALYST.includes(slot)) err(`${w}: slot not allowed`);
        if (!isObj(e) || !isInt(e.itemId) || !isStr(e.name) || typeof e.isTier !== 'boolean') { err(`${w}: bad entry`); continue; }
        statVec(e.alloc, `${w}.alloc`, false);
      }
    }
  }

  slotList(d.socketAddableSlots, 'socketAddableSlots');
  if (d.ascension !== undefined) {
    if (!isObj(d.ascension)) err('ascension not an object');
    else {
      slotList(d.ascension.slots, 'ascension.slots');
      if (!isObj(d.ascension.ilvls)) err('ascension.ilvls not an object');
      else for (const [from, to] of Object.entries(d.ascension.ilvls)) if (!isInt(to) || to <= Number(from)) err(`ascension.ilvls ${from}: not a higher integer`);
    }
  }
  if (!isInt(d.catalystCurrencyId) || d.catalystCurrencyId <= 0) err('catalystCurrencyId: not a positive integer');

  if (!isObj(d.talentNodeOrder)) err('talentNodeOrder: missing');
  else for (const [cls, nodes] of Object.entries(d.talentNodeOrder)) {
    if (!Array.isArray(nodes) || !nodes.every(isInt)) err(`talentNodeOrder[${cls}]: not an integer array`);
  }
  if (!isObj(d.craftedStatBonuses)) err('craftedStatBonuses: missing');
  else for (const [bonus, stats] of Object.entries(d.craftedStatBonuses)) {
    if (!isInt(Number(bonus)) || !Array.isArray(stats) || stats.length === 0 || !stats.every((s) => (STATS as unknown[]).includes(s))) {
      err(`craftedStatBonuses[${bonus}]: bad entry`);
    }
  }
  if (!isObj(d.talentMaxRanks)) err('talentMaxRanks: missing');
  else for (const [node, r] of Object.entries(d.talentMaxRanks)) {
    if (!isInt(r) || r < 1) err(`talentMaxRanks[${node}]: bad rank`);
  }

  return errors.length ? { ok: false, errors } : { ok: true, data: d as unknown as SeasonData };
}
