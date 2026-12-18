# Control Bar and Wider Page Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** One sticky bar holds the switches used most, Find gear and the locked items; the page uses wide screens.

**Architecture:** A new `ControlBar` component, rendered by `SolvePanel` (which owns the solve state) as the first
child of `main.layout`, spanning both grid columns and `position: sticky; top: 0`. The mode tabs leave `App`, the
buffs switch leaves `TargetsForm`, the sources switch leaves `OptionsForm`. The locks list leaves the left column; the
item picker stays there in its own panel. CSS widens `.app` and puts dolls and stat bars side by side.

**Tech Stack:** React 19, TypeScript, Vitest + Testing Library, plain CSS (`src/ui/app.css`).

**Spec:** `docs/superpowers/specs/2026-12-19-control-bar-design.md`

## Global Constraints

- Work on `main`; commit per task; never push without the user's "Push and deploy".
- Every visible string goes through `src/i18n/en.ts` and `uk.ts` (UK must have every key; existing test enforces it).
- Bar switch hints (columnHint, sourcesHint) become a "?" with the hint as `title` and `aria-label`, not visible text.
- Typing target numbers must still wait for Find gear (existing test "other edits still wait for the button").
- Phones (≤600 px): bar sticky, switches in one row with sideways scroll, lock chips wrap below.
- Max page width on wide screens: 1800 px.

## Review Focus

1. Switching mode wishlist → bag while no SimC export is loaded: the bar's auto re-search must not start (blocker set); the blocker hint must show in the bar.
2. A switch flipped while a search runs: one more search once it ends (as locks do), not a lost click.
3. Lock chips for a lock whose item is not in the data (anyVariant / unknown id): chip still shows a name and an ×.
4. Sources switch must not appear in bag mode (it does not apply there today).
5. Sticky bar must not cover the results column top: the results column's sticky `top` must account for the bar height.

---

### Task 1: ControlBar with switches, Find gear and lock chips

**Files:**
- Create: `src/ui/ControlBar.tsx`
- Modify: `src/ui/SolvePanel.tsx`, `src/ui/App.tsx`, `src/ui/TargetsForm.tsx`, `src/ui/OptionsForm.tsx`, `src/i18n/en.ts`, `src/i18n/uk.ts`
- Test: `tests/ui/controlBar.test.tsx`; update `tests/ui/solvePanel.test.tsx`, `tests/ui/forms.test.tsx`, `tests/ui/App.test.tsx`

**Interfaces:**
- Produces: `ControlBar(props: { inputs: Inputs; data: SeasonData; lang: Lang; onChange: (p: Partial<Inputs>) => void; onSolve: () => void; running: boolean; blocker: string | null })` rendering `<section className="panel control-bar" aria-label={t('controlBarLabel')}>`.
- New i18n keys: `controlBarLabel` (EN "Search settings", UK "Налаштування пошуку"), `lockedChipsLabel` (EN "Locked", UK "Закріплено").
- `SolvePanel` keeps `LockedItems` name but it now renders only the explanation and `ItemPicker` (panel title `lockedTitle` stays).

- [ ] **Step 1: Write failing tests in `tests/ui/controlBar.test.tsx`**
  - `the bar has mode, buffs and sources switches and Find gear` — render `SolvePanel` (wishlist): within `getByRole('region', { name: 'Search settings' })` find buttons "Season wishlist", "From bags", "No buffs", "With buffs", "M+ only"/"M+ and raid" (use the existing EN strings for `sourcesNoRaid` / `sourcesAll`), and "Find gear".
  - `sources switch is hidden in bag mode` — inputs.mode `'bag'`: no button named by `sourcesAll` in the bar.
  - `locked items show as chips with a remove button; clear all` — two locks: two `aria-label` "Remove lock: <slot>" buttons inside the bar; clicking one calls onChange with that slot gone; "Clear all locks" (`clearLocks`) gives `locked: {}`. No chips row when nothing is locked.
  - `an any-variant lock shows its item name and "(any variant)" on the chip` — lock `'w:<id>*'` from the fixture data.
  - `flipping a bar switch after a result searches again` — mirror "a lock change after a result starts a new search": after a result, click "With buffs" in the bar; the worker gets a second solve and no stale banner.
  - `a switch flipped while a search runs searches again once it ends` — mirror the existing lock test.
  - `bag mode without an export shows the blocker in the bar and starts nothing`.
- [ ] **Step 2:** `npx vitest run tests/ui/controlBar.test.tsx` — Expected: FAIL (no region "Search settings").
- [ ] **Step 3: Implement.** `ControlBar` in its own file; `SolvePanel` renders it first, passes `start` as `onSolve`; delete the old solve-bar Find gear button, `solve-float`, `barSeen` observer; keep error / dropped-locks / running banners right under the bar inside the results column. Auto re-search: widen the existing effect key from `locked` to `{ locked, mode, column, sources }` (same `result !== null && !running` guard). Remove the tabs from `App`, the column toggle from `TargetsForm`, the sources toggle from `OptionsForm` (keep their labels as the bar switches' group `aria-label`; hints go to a `?` `<span className="help" title=… aria-label=…>`).
- [ ] **Step 4: Update moved tests:** forms tests that clicked "No buffs" / sources in the forms now render `SolvePanel` bar or assert the forms no longer contain them; drop the "floating Find gear button" test; App test "settings and results are separate columns" keeps its assertions plus the bar existing.
- [ ] **Step 5:** `npx vitest run` and `npx tsc --noEmit` — Expected: all pass.
- [ ] **Step 6: Commit** `ui: one sticky bar for mode, buffs, sources, Find gear and locked items`.

### Task 2: Sticky bar, wider page, dolls beside the stat bars

**Files:**
- Modify: `src/ui/app.css`, `src/ui/Results.tsx`, `src/ui/useStickyTop.ts`
- Test: `tests/ui/results.test.tsx`, `tests/ui/stickyTop.test.tsx`

**Interfaces:**
- Consumes: `.control-bar` from Task 1.
- Produces: `stickyTop(height, viewport, margin = MARGIN, offset = 0)`; `useStickyTop(ref, offsetRef?)` adds the bar's height to the top.

- [ ] **Step 1: Failing tests:**
  - results: `dolls and stat bars sit together above the pick table` — `.result-top` contains `.gear-compare` and `.stat-bars`, and comes before `table.picks` in document order.
  - stickyTop: `stickyTop(300, 900, 12, 80)` → `92`; `stickyTop(1200, 900, 12, 80)` → `-312`.
- [ ] **Step 2:** run them — Expected: FAIL.
- [ ] **Step 3: Implement.** Results: wrap `GearCompare` and `StatBars` in `<div className="result-top">` (StatBars moves up from after the facts list). `stickyTop` gets `offset` added to both branches. CSS:
  - `.control-bar { position: sticky; top: 0; z-index: 30; }` with a solid background; rows: switches + Find gear, then `.lock-chips`.
  - `@media (min-width: 1100px)`: `.app { max-width: 1800px; }`, `main.layout` gets a first row for the bar (`grid-column: 1 / -1`).
  - `@media (min-width: 1500px)`: `.result-top { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 16px; align-items: start; }`.
  - `@media (max-width: 600px)`: `.control-bar .switches { overflow-x: auto; flex-wrap: nowrap; }`, chips wrap.
  - Remove `.tabs` margin rules and `.solve-float` rules that are now unused.
- [ ] **Step 4:** `npx vitest run`, `npx tsc --noEmit`, `npm run build` — Expected: pass.
- [ ] **Step 5: Commit** `ui: wider page; the bar sticks; dolls beside the stat bars`.

### Task 3: Browser check

- [ ] **Step 1:** `npm run build`, `preview_start {name:'preview'}`; at 2000×1000: bar visible after scrolling to the bottom; flip "With buffs" → new result without scrolling; lock an item from the table → chip appears; × removes it.
- [ ] **Step 2:** at 1280 px and at mobile preset: bar sticky, nothing overlaps, results column top not hidden under the bar.
- [ ] **Step 3:** screenshots for the user; stop the preview; ask "Push and deploy?".
