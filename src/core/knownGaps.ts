/**
 * Known accuracy gaps of the season data, shown on the page where they apply. Source: docs/data-sources.md, "Known gaps".
 * Talent names stay in English (the game has no Ukrainian client).
 */

/** Stat talents on choice or tiered nodes, skipped by the data build (a node rank does not say which option was taken). */
export const SKIPPED_STAT_TALENTS: Record<number, string[]> = {
  253: ['The Bell Tolls'], // Beast Mastery
  254: ['The Bell Tolls', 'On Target'], // Marksmanship
  259: ['Canny Strikes'], // Assassination
  260: ["Thief's Versatility"], // Outlaw
  269: ["Cyclone's Drift"], // Windwalker
  104: ['Wild Guardian'], // Guardian (tiered)
};

/** Night Elf "Touch of Elune" depends on the time of day, so the race data leaves it out. */
export const NIGHT_ELF_RACE_ID = 'night_elf';
