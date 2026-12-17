# Dark style redesign with item icons — design

Date: 2026-12-18 · Branch `redesign/dark-style` · Status: draft for approval

## Intent

The user dislikes the current look (system light/dark, plain system font, grey borders, blue buttons). They want the
site to feel like murlok.io: a dark, bold, WoW-fan-site look, with item icons. The solver, the numbers and the
workflow do not change; this is a visual redesign plus the data needed to show icons.

## Goals

- One dark theme in the murlok.io manner: near-black page, dark rounded cards with a faint border, big bold uppercase
  headings, a bright accent colour, item rows with icons and quality-coloured names.
- The accent colour follows the class of the chosen spec (Druid orange, Paladin pink, …); before a spec is chosen,
  the accent is a neutral green.
- Item icons next to every item the site lists: result picks and the locked-items list.
- Result stats shown as coloured bars with a target marker, in addition to the existing stats table.
- Works the same in EN and UA, on desktop and on a 375 px phone.

## Non-goals

- No hero art, splash images, class/spec portrait art, or murlok.io's logo, name, wording or assets. Only the style is
  borrowed.
- No change to the solver, the stat maths, the data values, URL/hash format or stored inputs.
- No light theme (the site becomes dark-only).
- No icons for gems, enchants, flasks or food (can come later).
- No self-hosted icons (the user chose Wowhead's image server; self-hosting is the fallback if that ever breaks).

## Anti-goals (a failure even if it "works")

- Any number on screen changes, or the golden tests move.
- UA text renders in a fallback font because the heading font has no Cyrillic.
- A missing or blocked icon breaks a row's layout or hides the item name.
- Text or the primary button fails contrast on any class accent.

## Decisions taken with the user

1. **Style C** from the mockups. The mockup page is committed next to this document as
   `docs/specs/2026-12-18-dark-style-mockup.html` (variant C, the third card) and is the visual reference:
   - Headings: **Unbounded** (700/800), uppercase, slight letter-spacing. Picked over Archivo Black, which murlok
     uses, because Archivo Black has no Cyrillic glyphs.
   - Body: **Manrope** (400/600/700/800), which has Cyrillic.
   - Page `#050506`, cards `#111114` with `#1e1e24` border, 14 px radius; muted text around `#8d8d98`.
   - Accent = class colour of the chosen spec; neutral green `#2fe39a` with no spec.
   - Stat colours (bars and labels): crit purple, haste orange, mastery white, versatility cyan, as in the mockup.
2. **Icons come from Wowhead's image server**: `https://wow.zamimg.com/images/wow/icons/medium/<icon>.jpg`
   (36 px; `large` = 56 px if a bigger size is wanted). The data only carries the icon *name*.

## Approaches considered (icons)

| | How | Trade-off | |
|-|-|-|-|
| 1 | Icon name + quality added to `season.json`; browser loads the picture from Wowhead | Least work, nothing new in the repo; depends on a third-party server — if it blocks us, rows fall back to a placeholder | **Chosen** |
| 2 | Data build downloads the ~486 icons into the site (~0.5–1 MB) | Independent of Wowhead; longer data build, Blizzard art committed to a public repo | Fallback |
| — | Blizzard's official render CDN | Answers 403 without an API key | Rejected |

## Design

### Data

- `ItemDef` gains `icon: string` (Wowhead/Blizzard icon file name, e.g. `inv_helm_leather_raidrogueulatek_d_01`) and
  `quality: number` (0–7, Blizzard item quality). Source: the Raidbots `equippable-items.json` the pipeline already
  reads (`scripts/data/extract-items.ts`). Checked against the cached download: the field is `icon`, a bare file name
  without path or extension; all 749 season items have one (486 distinct). Add `icon?: string` to `RbItem`
  (`scripts/data/sources/raidbots.ts`), which today lists `quality` but not `icon`.
- `scripts/data/validate.ts` and `src/data/validate.ts` accept the two fields; an item without an icon in the source
  gets `icon: ""` rather than failing the build.
- `season.json` is regenerated with `npm run data`, which reads the Raidbots and SimC files already cached in
  `scripts/data/.cache/` (no network needed while the cache is there). Every other value must stay identical (diff
  check: only the two new keys per item). If anything else differs, stop and report rather than accept it.
- `Candidate` gains `icon` and `quality`, copied from the item when candidates are built (wishlist, vault, catalyst
  twin, bag). A catalysed twin shows the tier item's icon and quality. A bag item unknown to the data has no candidate
  today (it is in "ignored"), so it needs none.

### Icon component

- One small `ItemIcon` component: `<img>` 36×36 (28×28 on phones), `loading="lazy"`, `alt=""` (the name is next to
  it), rounded 8 px, 2 px border in the quality colour.
- Empty icon name or a load error → a placeholder square in the quality colour; the row layout does not move.
- Quality colours (standard WoW): poor `#9d9d9d`, common `#ffffff`, uncommon `#1eff00`, rare `#0070dd`,
  epic `#a335ee`, legendary `#ff8000`, artifact `#e6cc80`, heirloom `#00ccff`. The item name uses the same colour.
- The quality shown is the item's quality as the data gives it, per item: two items with the same name but different
  data quality may show different colours. Do not derive a colour from the upgrade track. *(Designer's call.)*
- Contrast: the icon border always uses the exact quality colour. Item-name text uses the quality colour lightened
  just enough to reach 4.5:1 on the card background where it falls short (e.g. rare `#0070dd`). *(Designer's call.)*

### Theme

- Fonts loaded from Google Fonts with `display=swap`, Latin + Cyrillic subsets only, `preconnect` in `index.html`.
- `app.css` is rewritten around CSS variables; `--accent` and a matching `--accent-fg` are set on the app root from
  the chosen spec's class (`SpecDef.classId`). Class colours are the standard WoW class colours, kept in one table in
  the UI code.
- For each class accent, `--accent-fg` (text on accent buttons) is black or white, whichever passes WCAG AA 4.5:1;
  accent-coloured text on the page background must also pass 4.5:1. If a class colour is too dark on black for text
  (e.g. Shaman blue, DK red), lighten it for text use only.
- `color-scheme: dark` only; remove the light palette and the `prefers-color-scheme` blocks.
- Headings (`h1`, `h2`, card titles) in Unbounded uppercase; labels, inputs, tables in Manrope.
- Inputs, selects, textareas: dark fill (`#0b0b0d`), 1 px border, accent focus ring.
- Tabs (wishlist / from bags) and the No buffs / With buffs toggle: pill buttons, active one filled with the accent.
- The primary "Find gear" button: full-width, accent fill, heading font uppercase.
- Header: title "Will it fit?" in Unbounded, subtitle, language switch on the right; a faint accent glow behind the
  header (CSS gradient only, no images).
- Deviation colours (good / warn / bad) re-tuned for the dark background.

### Results

- Pick rows: icon, then name (quality colour) with slot and source as a muted line under it, ilvl on the right; gems,
  enchant and the lock button stay. Catalyst badge in the accent colour. On phones the existing card layout stays, with
  the icon at the left of each card.
- Locked-items list: same icon + quality-coloured name.
- New stat-bar block above the stats table: one vertical bar for each of the four secondary stats (`STATS`), height =
  achieved % in the selected column, a white tick at the target; a stat with no target shows its bar without a tick.
  All four bars share one scale so they compare at a glance: full height = the largest achieved or target value among
  the four × 1.15, so no bar or tick is clipped. Label `30.12%` + stat name. Purely visual (`aria-hidden`); the
  stats table stays as the accessible, exact record. *(Designer's call.)*

### Tests

- Existing tests (332) and golden checks pass unchanged.
- Data: validator accepts `icon`/`quality`; regenerated `season.json` differs from the current one only by those keys.
- UI: a pick row renders an `<img>` with the Wowhead URL for the item's icon; an empty icon or an `error` event shows
  the placeholder and keeps the name; quality colour class/variable matches the quality; accent changes with spec.
- Browser check on the built site: EN + UA, desktop + 375 px, wishlist and bag mode, a Holy Paladin and a Guardian
  Druid solve; no horizontal overflow; icons load.

## Left to the builder

- Exact spacing, sizes and transitions, within the mockup's look.
- Whether bars sit beside or above the table on desktop.
- Component/file split inside `src/ui/`.
