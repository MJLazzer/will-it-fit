/**
 * Data pipeline: `npm run data` (add `-- --refresh` to re-download sources).
 * Writes public/data/<season>/season.json and public/data/index.json. See docs/data-sources.md.
 * Uses only keyless sources (SimulationCraft on GitHub, Raidbots static data, wago.tools game tables); no Blizzard API credentials needed.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ArmorType, ItemDef, SeasonData, Slot } from '../../src/core/types';
import { validateSeasonData } from './validate';
import { SimcData } from './sources/simc';
import { loadRaidbots } from './sources/raidbots';
import { extractDr, extractRatingPerPct, extractScaling, maxLevelOf } from './extract-scaling';
import { extractCraftedStatBonuses, extractItems } from './extract-items';
import { extractRaces, extractSpecs, extractTalentLayout, type CharacterReport } from './extract-character';
import { extractBuffs, extractEnchants, extractGems } from './extract-consumables';
import { fetchMeta } from './extract-meta';
import { cachedText } from './sources/cache';
import { loadRaceClasses } from './sources/wago';
import { ASCENSION, ILVL_RANGE, SEASON_ID, SEASON_START, SIMC_BRANCH, SOCKET_ADDABLE_SLOTS, TRACKS, CATALYST_CURRENCY_ID } from './season-config';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const OUT_DIR = join(ROOT, 'public', 'data');

async function main() {
  console.log(`Building ${SEASON_ID}`);
  const simc = await SimcData.load(SIMC_BRANCH);
  const rb = await loadRaidbots();
  const maxLevel = maxLevelOf(simc);
  console.log(`  client data ${simc.wowVersion}, max level ${maxLevel}`);

  const scaling = extractScaling(simc, ILVL_RANGE.min, ILVL_RANGE.max);
  const { items, catalyst, report: itemReport } = extractItems(simc, rb.items, rb.instances);
  const charReport: CharacterReport = { unrepresentable: [], choiceNodeStatTalents: [], excludedSpecs: [] };
  const specs = extractSpecs(simc, charReport);
  const races = extractRaces(simc, await loadRaceClasses(simc.wowVersion));
  // Every spec must have some race that can play it; a race with no class means the bit mapping broke.
  const noRace = specs.filter((s) => !races.some((r) => r.classIds?.includes(s.classId)));
  const noClass = races.filter((r) => !r.classIds?.length);
  if (noRace.length || noClass.length) {
    console.error(`race/class table broken: specs with no race: ${noRace.map((s) => `${s.name} ${s.className}`).join(', ') || '-'}; races with no class: ${noClass.map((r) => r.name).join(', ') || '-'}`);
    process.exit(1);
  }
  const { buffs, notes: buffNotes } = extractBuffs(simc, maxLevel);

  // Weapon and trinket meta per spec: mythicstats.com, murlok.io as the fallback. A spec whose pages fail keeps the game rules.
  const today = new Date().toISOString().slice(0, 10);
  const metaBy = { mythicstats: 0, murlok: 0 };
  const trinketBy = { mythicstats: 0, murlok: 0 };
  const noMeta: string[] = [];
  const noTrinkets: string[] = [];
  for (const s of specs) {
    const get = (url: string) => cachedText(`meta/${url.replace(/^https:\/\//, '').replace(/[^a-z0-9.-]+/gi, '_')}.html`, url);
    const { weapon, trinkets } = await fetchMeta(s, items, get, today);
    if (weapon) { s.weaponMeta = weapon; metaBy[weapon.source]++; } else noMeta.push(`${s.name} ${s.className}`);
    if (trinkets) { s.trinketMeta = trinkets; trinketBy[trinkets.source]++; } else noTrinkets.push(`${s.name} ${s.className}`);
  }
  console.log(`  weapon meta: ${metaBy.mythicstats + metaBy.murlok}/${specs.length} specs (mythicstats ${metaBy.mythicstats}, murlok ${metaBy.murlok})`);
  console.log(`  trinket meta: ${trinketBy.mythicstats + trinketBy.murlok}/${specs.length} specs (mythicstats ${trinketBy.mythicstats}, murlok ${trinketBy.murlok})`);
  if (noMeta.length) console.warn(`  WARNING: no weapon meta (game rules only) for ${noMeta.join(', ')}`);
  if (noTrinkets.length) console.warn(`  WARNING: no trinket meta (any trinket) for ${noTrinkets.join(', ')}`);

  const data: SeasonData = {
    meta: { season: SEASON_ID, seasonStart: SEASON_START, patch: simc.wowVersion, generatedAt: new Date().toISOString(), maxLevel },
    items,
    tracks: TRACKS,
    scaling,
    ratingPerPct: extractRatingPerPct(simc, maxLevel),
    dr: extractDr(simc),
    specs,
    races,
    buffs,
    gems: extractGems(simc, maxLevel),
    enchants: extractEnchants(simc, maxLevel),
    catalyst,
    socketAddableSlots: SOCKET_ADDABLE_SLOTS,
    ascension: ASCENSION,
    catalystCurrencyId: CATALYST_CURRENCY_ID,
    ...extractTalentLayout(simc),
    craftedStatBonuses: extractCraftedStatBonuses(simc),
  };

  // Raidbots stat allocations are only a fallback; using them means SimC item data is missing items: fail.
  if (itemReport.allocFromRaidbots > 0) {
    console.error(`${itemReport.allocFromRaidbots} items have no SimC stat allocation (Raidbots fallback used); refresh the SimC data`);
    process.exit(1);
  }

  const v = validateSeasonData(data);
  if (!v.ok) {
    console.error(`season.json failed validation (${v.errors.length} errors):`);
    for (const e of v.errors.slice(0, 50)) console.error(`  ${e}`);
    process.exit(1);
  }

  // Off-hand shields/held items use the armor CR multiplier, off-hand weapons the weapon one; data has one per slot.
  const diff = Object.entries(scaling.crMultiplier).filter(([, m]) => m.armor !== m.weapon).map(([il]) => il);
  if (diff.length) console.warn(`  WARNING: armor and weapon CR multipliers differ at ilvl ${diff.join(', ')}`);

  const json = JSON.stringify(data);
  mkdirSync(join(OUT_DIR, SEASON_ID), { recursive: true });
  writeFileSync(join(OUT_DIR, SEASON_ID, 'season.json'), json + '\n');
  const index = { current: SEASON_ID, seasons: [{ id: SEASON_ID, path: `${SEASON_ID}/season.json` }] };
  writeFileSync(join(OUT_DIR, 'index.json'), JSON.stringify(index, null, 2) + '\n');

  printSummary(data, json.length);
  console.log('\nNotes:');
  for (const [why, list] of Object.entries(itemReport.skipped)) console.log(`  skipped ${list.length} items: ${why}`);
  const eo = itemReport.exportOnly;
  console.log(`  export-only items (sources: []): ${eo.catalystOffpiece} catalyst off-pieces, ${eo.skippedEncounter} from skipped encounters, ${eo.lastSeasonDungeon} from the previous season, ${eo.randomStats} random-stat drops`);
  console.log(`  items with SimC alloc missing (Raidbots used): ${itemReport.allocFromRaidbots}`);
  console.log(`  items with a socket stat penalty: ${itemReport.socketPenaltyItems.length}`);
  console.log(`  spec-restricted items (specIds set): ${itemReport.specRestricted}`);
  console.log(`  class-restricted non-tier items (specIds set): ${itemReport.classRestricted}`);
  for (const n of [...charReport.excludedSpecs, ...charReport.unrepresentable, ...buffNotes]) console.log(`  ${n}`);
  for (const n of charReport.choiceNodeStatTalents) console.log(`  stat talent on a choice / tiered node: ${n}`);
}

function printSummary(d: SeasonData, bytes: number) {
  console.log(`\nWrote public/data/${SEASON_ID}/season.json (${(bytes / 1024).toFixed(0)} KiB)`);
  console.log(`  items ${d.items.length}, specs ${d.specs.length}, races ${d.races.length}, buffs ${d.buffs.length}, gems ${d.gems.length}, enchants ${d.enchants.length}`);
  console.log(`  ratingPerPct ${JSON.stringify(d.ratingPerPct)}, dr ${JSON.stringify(d.dr)}`);

  const armors: ArmorType[] = ['cloth', 'leather', 'mail', 'plate'];
  const slots: Slot[] = ['head', 'neck', 'shoulder', 'back', 'chest', 'wrist', 'hands', 'waist', 'legs', 'feet', 'finger', 'trinket', 'main_hand', 'off_hand', 'two_hand'];
  // An item counts for an armour type if some spec of that armour type could wear it.
  const usable = (it: ItemDef, a: ArmorType) => d.specs.some((s) =>
    s.armorType === a
    && (it.armorType === null || it.armorType === a)
    && (it.specIds === null || it.specIds.includes(s.id))
    && (it.primaryStats.length === 0 || it.primaryStats.includes(s.primaryStat))
    && (it.weaponType === null || s.weapons.mainHandTypes.includes(it.weaponType) || s.weapons.offHandTypes.includes(it.weaponType)));
  console.log(`\n  ${'slot'.padEnd(10)} ${'total'.padStart(5)} ${armors.map((a) => a.padStart(8)).join('')}`);
  const missing: string[] = [];
  for (const slot of slots) {
    const list = d.items.filter((i) => i.slot === slot);
    const counts = armors.map((a) => list.filter((i) => usable(i, a)).length);
    console.log(`  ${slot.padEnd(10)} ${String(list.length).padStart(5)} ${counts.map((c) => String(c).padStart(8)).join('')}`);
    if (slot !== 'two_hand') counts.forEach((c, i) => { if (c === 0) missing.push(`${slot}/${armors[i]}`); });
  }
  if (missing.length) {
    console.error(`\nERROR: no items for ${missing.join(', ')}`);
    process.exit(1);
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
