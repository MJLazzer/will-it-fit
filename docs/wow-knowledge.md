# WoW knowledge notes

Game facts that matter for Gearonome, in our own words. Checked 2026-12-27, live patch 12.1.7, Midnight Season 2.
`data-sources.md` holds the formulas and data pipeline; this file holds how gearing works and where to look things up.

## Wowhead: how to look things up

- Item page: `wowhead.com/item=<id>`; the test servers are `/ptr-2/item=<id>` (12.2.0) and `/ptr/item=<id>` (12.1.7).
  `?bonus=a:b` sets the version (track, level). The tooltip gives stats, slot, loot specs, boss and drop chance.
- Lists: `/items`, `/items/gems`, `/item-sets`, `/spells/racial-traits`, `/currencies/season-2`. A list shows at most 1000 rows,
  so use the filters ("Current Season", slot, class, stat, "Requires Loot Specialization").
- Guides are written by hand and lag behind the database. When a guide and an item page disagree, trust the item page.
- `robots.txt` disallows AI crawlers. Open single pages by hand to check a fact; never crawl it or use it as a data source.
  The site's data comes from SimC, Raidbots and wago.tools.

## Upgrades (Season 2)

- Tracks have 6 steps; each step costs 20 Mistcrests of that track (1/6 to 6/6 = 100).
  Adventurer 266-282, Veteran 279-295, Champion 292-308, Hero 305-321, Myth 318-334. Same as our `tracks`.
- Steps up to the best level already reached in that slot need no crests. Player comments say trinkets need the same trinket.
- Crafted epics: 305-318 with Hero crests, 318-331 with Myth crests (80 crests).
- **Ascendant Venomstones** (from 2026-10-20): 10 stones raise a **weapon, off-hand / shield, trinket or neck** once, after which it cannot be upgraded:
  Hero 321 -> 328, Myth 334 -> 341, Hero crafted 318 -> 325, Myth crafted 331 -> 337. Items at 344 cannot be raised.
  Stones come from Heroic/Mythic raid bosses, M+ 10 and up, tier 11 bountiful delves and Nightmare prey.

## Where gear comes from (Season 2)

- M+ end chest / vault: +2 295/305, +6 305/311, +7 305/315, +8 308/315, +10 and up 311/318 (Myth 1/6).
- Raid drops: LFR 279, Normal 292, Heroic 305, Mythic 318. Raid vault is one track higher: 292, 305, 318, Mythic 334.
  The last two Mythic bosses and very rare items are 344, also from the vault.
- Vault slots: 2/4/6 raid bosses, 1/4/8 dungeons, 2/4/8 world activities. Lairs count as raid bosses.
- Bonus rolls: a Nebulous Voidcore from the vault (needs 3 filled slots) or one a week from Orin Straylight.

## Catalyst

- One charge every two weeks, plus one from an achievement. Not for crafted items; PvE items must be Veteran or higher.
- The result keeps the secondary stats and effects of the item put in. Set slots: head, shoulder, chest, hands, legs.
  Wrist, waist, feet and back change only the look.

## Coming: patch 12.2 "Eclipse", Season 3 (test server, may change)

- The patch: Blizzard's target is mid-February 2027 (likely 16 February, subject to change), moved on 2026-12-14 from late January
  for more polish. Season 3 has no confirmed date: "shortly after" the patch; about 23 February is a guess. Raid: The Worldcore.
- Item levels are reported about 45 higher than in Season 2 (secondary source). Prismcrests replace Mistcrests.
- **Fabled items** (389 on the test server): made at the Catalyst from Fabled Embers (Mythic raid bosses, M+ 16 and up).
  They have ordinary secondary stats plus special effects. Eight effects exist; they are effects, **not new secondary stats**.
  Chronosurge gives temporary haste, so it must not count towards the character-sheet haste target.
  One secondary source says two effects per item and four items per armour type; not checked on item pages.

## Compared with our data (2026-12-27)

| Check | Result |
|---|---|
| Track levels, crafted cap, raid and M+ caps | match |
| 17 Nek'zali items listed in Wowhead's raid loot guide | all in our data; 4 have another source there |
| Those 4 | the item pages of two (Soulslither Spaulders, Alluring Bubbleband) confirm our source; the other two were not opened |
| Kith'ix ring 281029 | tooltip tops out at Myth 6/6 334, which supports our cap of 334 |
| Ascendant Venomstones | were missing; added to the Season wishlist on 2026-12-27 (`ascension` in the data) |

## Sources

Wowhead guides: [item upgrades](https://www.wowhead.com/guide/midnight/item-level-gear-upgrades-dawncrests),
[bonus rolls and Venomstones](https://www.wowhead.com/guide/midnight/bonus-rolls-item-upgrades),
[Great Vault](https://www.wowhead.com/guide/systems/the-great-vault),
[Catalyst](https://www.wowhead.com/guide/midnight/matrix-catalyst-crafting-tier-set),
[raid loot](https://www.wowhead.com/guide/midnight/raids/the-venomous-abyss-rewards-gear-loot),
[Season 2](https://www.wowhead.com/guide/midnight/season-2-overview-dungeons-raids-dates).
12.2: [test server notes](https://www.wowhead.com/news/more-class-tuning-and-profession-changes-patch-12-2-ptr-development-notes-384333),
[delay](https://www.wowhead.com/news/midnight-patch-12-2-delayed-to-ensure-polished-experience-breaking-eight-week-384222),
[item levels](https://www.icy-veins.com/wow/news/midnight-season-3-pushes-your-gear-45-item-levels-higher-across-every-source/),
[Fabled items](https://buyboost.com/news/wow/wow-midnight-season-3-fabled-gear) (the last one is a boosting site, treat with care).

## Item level or exact stats (2026-12-28)

- Our own scaling data, 321 to 344: one item level adds about 0.94% primary stat, 0.41% secondary rating on armour and
  0.57% on rings and necks. wowutils.com gives nearly the same figures (0.94%, 0.42%, 0.62%).
- Guides put item level first (Icy Veins for Holy Paladin and Outlaw, Wowhead for Vengeance, Method for Protection Paladin;
  read as search summaries, not page by page). None gives a "one level = X% of a stat" rule; for one character, a sim decides.
- Measured for `ILVL_SLACK_AVG` (20 specs, M+ and raid, targets a strong set can nearly reach; miss = all four stats
  together, in percentage points):

  | levels allowed below the strongest set | average level | total miss |
  |---|---|---|
  | 0 | 341.0 | 15.1 |
  | 1 | 340.2 | 2.9 |
  | 2 (ours) | 339.5 | 0.85 |
  | 3 | 339.2 | 0.39 |
  | 5 | 338.8 | 0.19 |

  Past 2 the gain is a few tenths of a point, so 2 stays. Searches were cut at 2 s and some were not proven optimal.
