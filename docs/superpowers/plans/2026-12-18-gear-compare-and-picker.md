# Gear Comparison and Item Picker Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let the user lock any item (any variant, solver picks stats/catalyst) before searching, and show a two-doll "now → target" comparison with now/after stat bars.

**Architecture:** One small module defines lock matching (`*` item locks); model, problem building, state and the result rows use it. The picker is a pure options function plus a component in the locked-items list. The comparison is a pure status function over the SimC profile and the result, rendered as two paper dolls; `StatBars` gains optional "before" values.

**Tech Stack:** Vite 8, React 19, TypeScript 7, Vitest 5 + Testing Library (jsdom), HiGHS. No new dependencies.

**Spec:** `docs/specs/2026-12-18-gear-compare-and-picker-design.md`; mockup `docs/specs/2026-12-18-gear-compare-mockup.html` (layout A).

## Global Constraints

- No number in results or in `tests/golden/` may change.
- Item lock id: exact prefix + `*` — `w:<itemId>*` (wishlist), `b:<index>*` (bags). Matches the prefix itself and ids starting with prefix + `:` or `~`.
- Statuses and labels (EN / UA): keep "Keep" / "Лишити", upgrade "Upgrade" / "Апгрейд", catalyse "Catalyse" / "Каталізувати", replace "Replace" / "Замінити".
- Doll order: left head, neck, shoulder, back, chest, wrist; right hands, waist, legs, feet, finger1, finger2, trinket1, trinket2; bottom main_hand, off_hand (off hand hidden when neither side has one).
- Marks: replace / catalyse = accent ring + dot; upgrade = yellow `#facc15` ring + dot; keep = none; changed current-side cells dimmed.
- "Now" stats = `currentPercents(resultInputs, data).pct` (same values as next to the targets). "Now" gear = `profile.equipped` of `resultInputs.simcText`.
- Picker list capped at 50 rows; search = case-insensitive substring on the item name.
- Every new string in `src/i18n/en.ts` and `src/i18n/uk.ts`.
- Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Work on branch `feature/gear-compare-picker`; do not push.

## Review Focus

1. A picked crafted item in wishlist mode: the result shows it with the stat pair that best fits the targets, not a fixed one (Task 1 test `item lock lets the solver choose the crafted pair`).
2. A ring that moved from finger1 to finger2 between now and target shows "Keep" on both dolls (Task 4 test `ring moved between slots is keep`).
3. Picking a two-hander for main hand while an off-hand lock exists: off-hand lock removed with a note, no infeasible run (Task 3 test `two-hander clears the off-hand lock`).
4. A saved link / localStorage with an item lock from older data whose item no longer exists: lock dropped with the existing notice, no crash (Task 1 test `item lock dropped when no variant fits`).
5. Comparison when the export has an empty slot or an item unknown to the data: placeholder cell, status "Replace", no throw (Task 4 test `empty or unknown worn slot is replace`).

---

### Task 1: Item locks in state, problem and solver

**Files:**
- Create: `src/solver/locks.ts`
- Modify: `src/solver/model.ts` (the `lock_<pos>` row), `src/ui/problem.ts` (`buildProblem` lock filter, dedupe key), `src/ui/state.ts` (`dedupeLocks` default key)
- Test: `tests/solver/locks.test.ts`, `tests/solver/solve.test.ts`, `tests/ui/problem.test.ts`, `tests/ui/state.test.ts`

**Interfaces:**
- Produces (in `src/solver/locks.ts`):
  - `isItemLock(lock: string): boolean` — ends with `*`.
  - `lockMatches(lock: string, candidateId: string): boolean` — exact equality for exact locks; prefix rule (Global Constraints) for item locks.
  - `lockItemKey(lock: string): string` — physical-item key: item lock → prefix without `*`; exact lock → id with `~cat` and a trailing `:<a>-<b>` pair removed (so all variants of one item share a key).
  - `itemLockFor(candidateId: string): string` — the item lock for a candidate: `lockItemKey(id) + '*'`.
- Model: the lock row sums the group's variables whose `cand.id` satisfies `lockMatches(lock, cand.id)`. `solve.ts` stays unchanged on purpose: its surplus-catalyst revert treats item-locked positions as free, and the reverted original still satisfies the item lock.
- `buildProblem`: keep a lock when some candidate matching it fits the position's group; `dedupeLocks(fits, lockItemKey)`.
- `dedupeLocks` default `itemKey` becomes `lockItemKey`.

- [ ] **Step 1: Write failing tests.**
  - `locks.test.ts`: `lockMatches('w:12*','w:12')`, `('w:12*','w:12:crit-haste')`, `('w:12*','w:12~cat')`, `('w:12*','w:12:crit-haste~cat')` all true; `('w:12*','w:123')` false; `('w:12','w:12~cat')` false; `lockItemKey('w:12:crit-haste~cat') === 'w:12'`; `lockItemKey('b:3*') === 'b:3'`; `itemLockFor('w:12:vers-crit~cat') === 'w:12*'`.
  - `solve.test.ts`: `item lock lets the solver choose the crafted pair` (problem with a crafted item's 6 pair candidates and an item lock on its position; targets favour crit+haste → the pick's `craftedStats` is `['crit','haste']`); `item lock is satisfied by the catalysed twin when the set needs it` (requireSet with 3 tier pieces + item lock on a twinable piece → pick is the twin); `exact lock still pins one variant`.
  - `problem.test.ts`: `item lock kept when any variant fits`; `item lock dropped when no variant fits` (lock `w:999999*` → in `droppedLocks`, not in `problem.locked`).
  - `state.test.ts`: `item lock survives hash and storage round-trip`; `dedupeLocks collapses an item lock and an exact lock of the same item` (`{ trinket1: 'w:5*', trinket2: 'w:5' }` → only trinket1).
- [ ] **Step 2: Run** `npx vitest run tests/solver tests/ui/problem.test.ts tests/ui/state.test.ts` — expected: the new tests FAIL.
- [ ] **Step 3: Implement** the Interfaces block.
- [ ] **Step 4: Run** `npm test` — expected: all pass, golden included.
- [ ] **Step 5: Commit** `solver: item locks match any variant of an item`.

### Task 2: Item locks in the result rows and the locked list

**Files:**
- Modify: `src/ui/Results.tsx` (`PickRow` locked state and toggle), `src/ui/problem.ts` (`lockLabel`)
- Test: `tests/ui/results.test.tsx`, `tests/ui/problem.test.ts`

**Interfaces:**
- Consumes: `lockMatches`, `lockItemKey` (Task 1); `groupOf` (model).
- Produces: a row is locked when any lock on a position of its group matches the candidate; pressing its button removes that lock. `lockLabel` for `w:<id>*` / `b:<i>*` returns the item's name, icon, quality, `catalyzed: false`, plus `anyVariant: true` (exact locks: `anyVariant: false`).

- [ ] **Step 1: Write failing tests:** `row is locked by a matching item lock` (lock `{ trinket2: 'w:7*' }`, pick in trinket1 with id `w:7` → that row has class `locked`, button pressed); `unlocking an item-locked row removes the item lock`; `lockLabel names an item lock` (`lockLabel('w:1001*', data, null)` → name `Test Helm`, `anyVariant: true`).
- [ ] **Step 2: Run** `npx vitest run tests/ui/results.test.tsx tests/ui/problem.test.ts` — expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm test` — expected: all pass.
- [ ] **Step 5: Commit** `ui: result rows and lock labels understand item locks`.

### Task 3: Item picker

**Files:**
- Create: `src/ui/picker.ts`, `src/ui/ItemPicker.tsx`
- Modify: `src/ui/SolvePanel.tsx` (`LockedItems`: shown whenever a spec is chosen; "+ Add item" opens `ItemPicker`), `src/ui/app.css`, `src/i18n/en.ts`, `src/i18n/uk.ts`
- Test: `tests/ui/picker.test.ts`, `tests/ui/itemPicker.test.tsx`

**Interfaces:**
- Consumes: `wishlistCandidates`, `bagCandidates`, `snapLevel`, `maxTrackIlvl`, `candidateGroups`, `lockItemKey`, `itemLockFor`, `ItemIcon`, `qualityText`.
- Produces (in `picker.ts`):
  - `type PickerSlot = 'head'|'neck'|'shoulder'|'back'|'chest'|'wrist'|'hands'|'waist'|'legs'|'feet'|'finger'|'trinket'|'main_hand'|'off_hand'` (= model group names).
  - `interface PickerOption { key: string /* lockItemKey */; name: string; icon: string; quality: number; ilvl: number; source: string; twoHand: boolean; pairs: [Stat, Stat][] /* crafted pairs, [] otherwise */; canCatalyse: boolean; }`
  - `pickerCandidates(inputs: Inputs, data: SeasonData, profile: SimcProfile | null): Candidate[]` — the current mode's candidates exactly as `buildProblem` would generate them; `[]` without a spec (or bags mode without a profile).
  - `pickerOptions(cands: Candidate[], spec: SpecDef, slot: PickerSlot, query: string): PickerOption[]` — candidates whose `candidateGroups` include `slot`, grouped by `lockItemKey(id)`, filtered by name substring (case-insensitive), sorted by name, max 50.
  - `addLock(locked: Inputs['locked'], slot: PickerSlot, lock: string, twoHand: boolean): { locked: Inputs['locked']; clearedOffHand: boolean }` — finger/trinket: first free position of the pair, else replace position 2; other slots: that position; `twoHand` on main_hand removes an `off_hand` lock and reports it; then `dedupeLocks`.
  - `variantLock(key: string, pair: [Stat, Stat] | null, catalyse: boolean | null): string` — `null`/`null` → `key + '*'`; pair → `${key}:${a}-${b}`; `catalyse === true` → append `~cat`; `catalyse === false` → no suffix.
- `ItemPicker` props `{ inputs, data, lang, onChange }`: slot select, search input, option list (icon, name in `qualityText`, source, ilvl), a "Choose" button per row; after choosing, for an option with `pairs.length > 1` (wishlist crafted items; in bags the export fixes the pair) a Stats select ("Site chooses" + each pair) and for `canCatalyse` a Catalyst select ("Site chooses" / "Yes" / "No"); changing either rewrites that position's lock with `variantLock`. Keyboard-usable (native controls). Shows the off-hand note when `clearedOffHand`.

- [ ] **Step 1: Write failing tests.**
  - `picker.test.ts`: `lists only items that fit slot and spec` (plate chest not listed for the cloth spec in the candidates fixture); `one row per physical item` (a crafted item's 6 pairs + twins → 1 option with 6 `pairs`, `canCatalyse` true); `search filters by name` (`'cloak'` matches `Cloth Dungeon Cloak`); `addLock puts a trinket into the first free position` and `replaces trinket2 when both are taken`; `two-hander clears the off-hand lock`; `variantLock builds exact ids` (`variantLock('w:4',['crit','haste'],true) === 'w:4:crit-haste~cat'`, `variantLock('w:4',null,null) === 'w:4*'`); `no spec gives no candidates`.
  - `itemPicker.test.tsx`: `choosing an item adds an item lock` (pick a trinket → `onChange` called with `locked.trinket1` ending in `*`); `stats select rewrites the lock to an exact pair`; `add button disabled without a spec`.
- [ ] **Step 2: Run** `npx vitest run tests/ui/picker.test.ts tests/ui/itemPicker.test.tsx` — expected: FAIL.
- [ ] **Step 3: Implement** per the Interfaces block; strings in both languages.
- [ ] **Step 4: Run** `npm test` — expected: all pass.
- [ ] **Step 5: Commit** `ui: pick any item for a slot before searching`.

### Task 4: Comparison statuses

**Files:**
- Create: `src/ui/compare.ts`
- Modify: `src/core/candidates.ts` (export the worn stat pair)
- Test: `tests/ui/compare.test.ts`

**Interfaces:**
- Produces:
  - `wornStatPair(it: SimcItem, data: SeasonData): [Stat, Stat] | null` exported from `candidates.ts` (today's private `rolledStats` with `data.craftedStatBonuses`).
  - `type CompareStatus = 'keep' | 'upgrade' | 'catalyse' | 'replace'`.
  - `interface CompareCell { name: string; icon: string; quality: number; ilvl: number }`.
  - `interface SlotCompare { pos: Position; now: CompareCell | null; next: CompareCell | null; status: CompareStatus; ownHigher: number | null /* worn ilvl when above the target's */ }`.
  - `compareGear(profile: SimcProfile, result: SolveResult, data: SeasonData, mode: Inputs['mode']): SlotCompare[]` — one entry per position in doll order (Global Constraints), off_hand only when either side has one.
- Rules (spec §3 + decisions 1–3): physical item of a worn item = `statsFrom ?? itemId`; worn is catalysed when `statsFrom` is set or its item is a tier piece. Bags mode: keep when the pick is `b:<i>` / `b:<i>~cat` with `i` that worn item's index in `[...equipped, ...bags]` and the catalysed state is unchanged or already catalysed. Wishlist: same physical item id (candidate `itemId`) and same crafted pair (`wornStatPair` vs `craftedStats`) → keep if target ilvl ≤ worn (set `ownHigher` when <), upgrade if higher; target catalysed and worn not → catalyse; else replace. Ring and trinket pairs: match each target to a worn item of the same pair first (keep/upgrade/catalyse), then assign the rest; a matched item keeps the target's position. `now` cells use the worn item's own id for icon/quality (tier piece icon for a catalysed piece); unknown id → `icon: ''`, quality 1.

- [ ] **Step 1: Write failing tests** (profiles built from `tests/fixtures/simc` helpers / small inline SimcProfile objects with the candidates fixture data): `same item same level is keep`; `same item higher target level is upgrade`; `worn above target level is keep with ownHigher`; `catalysed twin of worn plain item is catalyse`; `already catalysed worn piece kept as twin is keep`; `different crafted pair is replace`; `ring moved between slots is keep`; `empty or unknown worn slot is replace`; `bags mode keeps an equipped item by index`; `off hand omitted when neither side has one`.
- [ ] **Step 2: Run** `npx vitest run tests/ui/compare.test.ts` — expected: FAIL.
- [ ] **Step 3: Implement** per the Interfaces block.
- [ ] **Step 4: Run** `npm test` — expected: all pass.
- [ ] **Step 5: Commit** `ui: compare worn gear with the result per slot`.

### Task 5: Comparison view and now/after bars

**Files:**
- Create: `src/ui/GearCompare.tsx`
- Modify: `src/ui/StatBars.tsx` (optional `before?: StatVector`), `src/ui/Results.tsx` (new props `profile: SimcProfile | null`, `before: StatVector | null`; render `GearCompare` above the picks table and pass `before` to `StatBars`), `src/ui/SolvePanel.tsx` (parse `shown.simcText`, compute `currentPercents(shown, data)`), `src/ui/app.css`, `src/i18n/en.ts`, `src/i18n/uk.ts`
- Test: `tests/ui/gearCompare.test.tsx`, `tests/ui/statBars.test.tsx`, `tests/ui/solvePanel.test.tsx`

**Interfaces:**
- Consumes: `compareGear` (Task 4), `ItemIcon`, `equippedAvgIlvl`, `currentPercents`.
- Produces: `<GearCompare profile={SimcProfile | null} result={SolveResult} data mode lang equippedAvg={number | null} />` — with a profile two dolls ("Now on you" / "Target", UA "Зараз на тобі" / "Ціль"), arrow between, average ilvl in each middle panel, legend; without a profile only the target doll and the hint "Paste a SimC export to compare with what you wear" / "Встав SimC-експорт, щоб порівняти з тим, що на тобі". Each cell: `ItemIcon` 40 px, ilvl overlay, `title` = item name (plus "you already have <ilvl>" / "у тебе вже <ilvl>" when `ownHigher`), `aria-label` "<Slot>: <now> <ilvl> → <next> <ilvl>, <status>". Below 600 px the dolls stack and the arrow points down.
- `StatBars` with `before`: each stat gets a grey `.fill.old` (`#4a4a55`) bar beside the coloured one and a struck-through `before` value above the after value; `barScale` includes `before` values.

- [ ] **Step 1: Write failing tests:** `two dolls with a profile, target only without`; `changed slots carry their status mark` (a replace cell has class `rep`, upgrade `upg`, keep none); `cell aria-label names both items and the status`; `statBars draws a before bar per stat and scales to include it`; `solvePanel passes the current percentages as before` (rendered before value for crit equals `currentPercents(...).pct.crit.toFixed(2)`).
- [ ] **Step 2: Run** `npx vitest run tests/ui/gearCompare.test.tsx tests/ui/statBars.test.tsx tests/ui/solvePanel.test.tsx` — expected: FAIL.
- [ ] **Step 3: Implement** to mockup layout A with the Global Constraints marks.
- [ ] **Step 4: Run** `npm test` and `npm run build` — expected: all pass, build ok.
- [ ] **Step 5: Browser check** (`npm run build`, preview server): EN + UA, 1280 + 375 px. Wishlist with the Holy Paladin golden export pasted, crit target 30: dolls show, statuses plausible, "now" crit bar equals the value next to the crit target, result crit still `30.00%`. Before searching, "+ Add item" → Trinket → pick one → search → it appears in the result. Bags mode: a kept equipped item shows "Keep". No horizontal overflow at 375 px.
- [ ] **Step 6: Commit** `ui: now-vs-target paper dolls and now/after stat bars`.

### Task 6: Final check

- [ ] **Step 1:** `npm test`, `npx tsc --noEmit`, `npm run build` — all green; report the test count.
- [ ] **Step 2:** `git diff main --stat -- public/data tests/golden` — empty.
