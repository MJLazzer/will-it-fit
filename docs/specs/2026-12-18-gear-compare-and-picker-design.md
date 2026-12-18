# Gear comparison and item picker — design

Date: 2026-12-18 · Status: draft for approval · Mockup: `docs/specs/2026-12-18-gear-compare-mockup.html` (layout A)

## Intent

Two additions the user asked for after the dark redesign:

1. **See, visually, what you wear now and what you need to get.** After a search the user wants a character-window
   style picture: their current gear on the left, the computed target set on the right, with the slots that change
   standing out, and stats "now → after".
2. **Build the set around an item they insist on.** E.g. "I want this trinket and only this one — pick the rest
   around it". Today an item can only be locked after it appears in a result; the user wants to pick any item for a
   slot before searching.

## Goals

- A comparison block, layout A of the mockup: two "paper dolls" (Зараз на тобі → Ціль), game-like slot order,
  icons with item level, changed slots highlighted, a per-slot status, average item level now / after.
- Stat bars "now → after": a grey bar for now, the stat-coloured bar for after, the white target tick.
- A picker: "+ Додати предмет" in the locked-items list, available before any search; choose a slot, search by
  name, pick; the item is required in the next search.
- A picked item is locked as *the item*, not one variant of it: the solver chooses crafted stats and whether to
  catalyse (user's choice). The user may optionally fix the crafted stats or the catalyst choice in the picker.

## Non-goals

- No per-swap stat deltas ("this swap gives +1.2% crit") — the user wanted the visual, not the numbers per swap.
- No character model or 3D render; the middle of each doll is a plain panel.
- No comparison without a SimC export (the site only knows what you wear from it).
- No change to how result-row "Закріпити" works: it keeps locking the exact variant shown.

## Anti-goals

- Any number in results or the golden checks changes.
- The "now" stats in the comparison differ from the "now" percentages already shown next to the targets.
- A ring or trinket that only moved between slot 1 and slot 2 shows as a replacement.
- A lock the solver cannot satisfy hangs or silently disappears (existing "dropped locks" notice must cover it).

## Approaches considered (picker lock semantics)

| | How | Trade-off | |
|-|-|-|-|
| 1 | Picker locks one exact variant; the user also picks crafted stats and catalyst yes/no | No solver change; forces choices the solver makes better | Rejected |
| 2 | Picker locks the item; the solver picks the variant; optional manual fix of stats / catalyst | Small solver change (lock matches any variant) | **Chosen by the user** |

The comparison has one sensible build: a pure UI view over the existing result, the SimC profile and the existing
"current %" computation.

## Design

### 1. Item locks (any variant)

- `Inputs.locked` stays `Partial<Record<Position, string>>`. A value ending in `*` is an **item lock**: `w:<itemId>*`
  (wishlist) or `b:<index>*` (bags). It matches every candidate whose id is the prefix itself or starts with the
  prefix followed by `:` or `~` (crafted pairs `w:<id>:crit-haste`, catalyst twins `…~cat`). A value without `*`
  keeps today's meaning (exact candidate).
- The picker's optional fixes turn the lock into an exact id: fixed crafted stats → `w:<id>:<a>-<b>` (plus `~cat` if
  catalyst is fixed to yes); catalyst fixed to "no" → exact id without `~cat`. "Сайт вибере" leaves `*`.
- `buildProblem` keeps an item lock if at least one matching candidate fits the locked position; otherwise it is
  dropped and reported like today's dropped locks. `dedupeLocks` treats an item lock's physical item as the prefix
  (two locks on the same physical item collapse, as today).
- Solver (`src/solver/model.ts`, the `lock_<pos>` row): the sum over the position's group of candidates matching the
  lock (exact id, or prefix for an item lock) `= 1`. Nothing else in the model changes.
- URL hash and localStorage round-trip item locks (they are plain strings; the decoder already keeps any string).
- `lockLabel` resolves an item lock to the item's name and icon.

### 2. Picker

- The locked-items list (`SolvePanel`, "Закріплені предмети") is always shown once a spec is chosen, with a
  "+ Додати предмет" button. Before a spec is chosen the button is disabled with a hint.
- Clicking it opens an inline panel (not a modal): a slot select (Голова … Зброя, Друга рука; Кільце and Тринька
  as one entry each), a search field (case-insensitive substring on the name, EN names as in the data), and a list of
  matching items: icon, name in quality colour, source, item level as the search would use it.
- The list comes from the current mode's candidates for the chosen spec (wishlist: season items at the selected level
  with vault setting; bags: what the export holds), grouped to one row per physical item. Items that cannot fill the
  slot for this spec are not listed. At most 50 rows shown; the rest via search.
- Picking a row adds the lock: for Кільце / Тринька into the first free position of the pair (both taken → replace
  the second); for other slots into that position, replacing any existing lock there.
- After picking, a crafted item shows a "Стати" select (Сайт вибере · each of its stat pairs) and a catalysable item
  shows "Каталізатор" (Сайт вибере · Так · Ні). Changing them rewrites the lock id (§1).
- Locks from the picker and from result rows live in the same list; removing works as today.
- EN and UA strings for every new label.

### 3. Comparison

- Shown above the results table when a result exists and the result's inputs include a SimC export that parses.
  Without an export: only the "Ціль" doll, with a one-line hint to paste the export for a comparison.
- Doll layout (game order): left column head, neck, shoulder, back, chest, wrist; right column hands, waist, legs,
  feet, finger1, finger2, trinket1, trinket2; bottom main hand and off hand (off hand cell hidden on both dolls when
  neither side has one). Middle panel shows average item level (now: existing `equippedAvgIlvl`; after: the result's
  `avgIlvl`).
- Each cell: `ItemIcon` (36–40 px) with the item level over its corner; empty slot = placeholder. Current items take
  icon/quality from `data.items` by item id (unknown → placeholder, quality 1).
- Per-slot status, computed by one pure function:
  - **Лишити** — the same physical item in the same state: bags mode, the picked candidate is that equipped item
    (`b:<i>` with `i` its index, not catalysed); wishlist mode, same item id, same or lower target item level,
    not catalysed.
  - **Апгрейд** — same item id, target item level higher (wishlist), not catalysed.
  - **Каталізувати** — same item id, target is the catalysed twin.
  - **Замінити** — anything else (different item, different crafted stats, empty slot).
  - Rings and trinkets are matched as pairs before statuses are given, so a moved item is not a replacement.
- Target-side highlight: Замінити = accent ring + accent dot, Апгрейд = yellow ring + dot, Каталізувати = accent ring
  with the catalyst badge colour; Лишити = no mark. Current-side cells that change are dimmed.
- Hover / focus on a cell shows the item name (title); each cell has an accessible label
  "<Слот>: <now name> <ilvl> → <new name> <ilvl>, <status>". A legend under the dolls explains the marks.
- Stat bars: `StatBars` gains optional `before` values; when given, each stat shows a grey "now" bar beside the
  coloured "after" bar and a struck-through "now" value above the after value. "Now" = `currentPercents` for the
  result's inputs (the same values as next to the targets), in the selected column.
- Phones (< 600 px): the two dolls stack (now above, target below) with the arrow pointing down.

### Tests

- Solver: an item lock on a crafted item makes the solver pick one of its stat pairs (the best for the targets) and
  matches a catalysed twin; an exact lock still pins one variant; golden tests unchanged.
- `buildProblem`: item lock kept when any variant fits, dropped and reported when none does.
- State: item lock survives hash and storage round-trip; `dedupeLocks` collapses an item lock and an exact lock on
  the same item.
- Picker: lists only items fitting slot and spec, one row per physical item; search filters; picking adds an item
  lock into the right position (pair handling); stats / catalyst selects rewrite the id.
- Comparison status function: keep / upgrade / catalyse / replace cases, ring pair swap is "keep", empty slot is
  replace, bag-mode keep by index.
- Comparison view: renders two dolls with a profile, only the target doll without; "now" bar values equal
  `currentPercents`.
- Browser check: EN + UA, desktop + 375 px, wishlist + bags, Holy Paladin golden export; pick a trinket before
  searching and see it in the result.

## Left to the builder

- Component split, exact sizes and spacing within mockup A.
- Picker keyboard handling details (must be keyboard-usable).
- Whether the picker shows the source as text or a short label.

## Decisions taken after the builder check (designer's calls)

1. **Already-catalysed worn piece.** The physical item is the original the tier piece was made from (`statsFrom` when
   present, else the worn item id). Matching uses that "physical item id". If the target is the catalysed twin of
   that item and the worn piece is already catalysed → **Лишити**; if the worn piece is not catalysed → **Каталізувати**.
   The "now" cell shows what is worn (the tier piece's icon); the target cell shows the candidate's icon.
2. **Worn item level above the wishlist level.** Status is **Лишити** (you already have it, better). The target cell
   still shows the computed item level, with a title "у тебе вже <ilvl>"; averages stay as computed
   (`result.avgIlvl`, `equippedAvgIlvl`) — the comparison never edits result numbers.
3. **Same crafted / random-stat item.** Same physical item and the worn stat pair equals `candidate.craftedStats`
   (expose the existing worn-pair resolution from `candidates.ts` as a function). Gems and enchants are ignored:
   same item with other gems / enchant is **Лишити**.
4. **Item lock in result rows.** A row shows as locked when its candidate matches any lock in its slot group
   (exact id, or prefix for an item lock — rings / trinkets are pooled). Pressing the row's button on such a row
   removes that lock (toggle off), as for exact locks today.
5. **Weapons and conflicting locks.** Picker slots: Зброя → `main_hand` (items that fit the main-hand group for the
   spec, two-handers included), Друга рука → `off_hand`. Picking a two-hander for Зброя removes an off-hand lock
   (with a one-line note). Any other combination the solver cannot satisfy ends in the existing "no valid set"
   banner — never a hang.
6. **Bags mode selects.** "Стати" is hidden in bags mode (the export fixes the pair); "Каталізатор" is shown only when
   the item has a catalyst twin. "Так" with no charges left ends in the existing "no valid set" banner.
7. **Dedupe key.** For item locks the physical-item key is the bare prefix (`w:<id>` / `b:<i>`), so an item lock and
   any exact lock of the same item (any crafted pair) collapse to one. Exact locks keep today's key.
8. **"Now" data.** Always `profile.equipped` of the export the result was computed with (`resultInputs.simcText`),
   in both modes; its `position` gives finger1/2 and trinket1/2.
