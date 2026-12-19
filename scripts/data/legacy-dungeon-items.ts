/**
 * Legacy dungeons of the previous season's Mythic+ pool (Midnight Season 1). Raidbots no longer lists a source for their
 * loot, so the item ids are taken from each dungeon's Wowhead "Drops" tab (equippable, rare or better, known to Raidbots),
 * fetched 2026-12-19. Kept export-only like the rest of Season 1 (see SOURCES). Each new season: replace with the legacy
 * dungeons of the season that just ended (docs/data-sources.md, "Export-only items").
 */
export const PREVIOUS_SEASON_LEGACY_DUNGEON_ITEMS: Record<string, number[]> = {
  // Algeth'ar Academy: https://www.wowhead.com/zone=14032 (Drops)
  "Algeth'ar Academy": [
    193701, 193703, 193704, 193705, 193706, 193707, 193708, 193709, 193710, 193711, 193712, 193713,
    193714, 193715, 193716, 193717, 193718, 193719, 193720, 193721, 193722, 193723, 258529, 258531,
  ],
  // Pit of Saron: https://www.wowhead.com/zone=4813 (Drops)
  "Pit of Saron": [
    49801, 49802, 49803, 49804, 49805, 49806, 49807, 49808, 49809, 49810, 49811, 49812,
    49813, 49816, 49817, 49818, 49819, 49820, 49821, 49822, 49823, 49824, 49825, 49826,
    50227, 50228, 50229, 50230, 50233, 50234, 50235, 50259, 50262, 50263, 50264, 50265,
    50266, 50267, 50268, 50269, 50270, 50271, 50272, 50273, 50283, 50284, 50285, 50286,
    133485, 133486, 133487, 133488, 133489, 133490, 133491, 133492, 133493, 133494, 133495, 133496,
    133497, 133498, 133499, 133500, 133501, 133502, 133503, 133504, 133505, 133506, 133507, 133508,
    133517, 252421,
  ],
  // Skyreach: https://www.wowhead.com/zone=6988 (Drops)
  "Skyreach": [
    110006, 110011, 110016, 110030, 110031, 110032, 110033, 110034, 112238, 112239, 112240, 112241,
    112242, 133597, 252411, 252418, 252420, 258046, 258047, 258048, 258049, 258050, 258218, 258412,
    258436, 258438, 258472, 258484, 258574, 258575, 258576, 258577, 258578, 258579, 258580, 258581,
    258582, 258583, 258584, 258585, 258586, 258587,
  ],
  // The Seat of the Triumvirate: https://www.wowhead.com/zone=8910 (Drops)
  "The Seat of the Triumvirate": [
    151299, 151300, 151301, 151302, 151303, 151304, 151305, 151307, 151308, 151309, 151310, 151311,
    151312, 151313, 151314, 151315, 151316, 151317, 151318, 151319, 151320, 151321, 151322, 151323,
    151324, 151325, 151326, 151327, 151328, 151329, 151330, 151331, 151332, 151333, 151336, 151337,
    151338, 151339, 151340, 258514, 258516, 258523, 258524, 258525,
  ],
};
