# Layout, Tooltip, Importance Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Two-column page on wide screens, game-style item tooltips with compare in the paper dolls, "Importance" fields prefilled and explained.
**Architecture:** Pure data first (per-item info for worn and picked items, miss list), then components (ItemTooltip, cells as buttons), CSS last.
**Tech Stack:** React 19, TS 7, Vitest 5 + Testing Library. **Spec:** `docs/specs/2026-12-18-layout-tooltip-importance-design.md`

## Global Constraints
- No number in results or `tests/golden/` changes. Tooltip ratings = solver ratings.
- New strings in `src/i18n/en.ts` and `src/i18n/uk.ts`. Long stat names: EN Critical Strike / Haste / Mastery / Versatility; UA Критичний удар / Швидкість / Майстерність / Універсальність.
- Miss threshold 0.5 (percentage points). Importance default 1.
- Branch `feature/layout-tooltip-importance`; commits end with the Co-Authored-By line.

## Review Focus
1. Worn item unknown to the data or at an ilvl without scaling: tooltip shows name and ilvl, no stat lines, no throw (Task 3 test `unknown worn item has no stat lines`).
2. Saved inputs from before this change (weights `{}`): fields show 1, results unchanged (Task 1 test `old saved weights fill with 1`).
3. Tooltip on the right-hand column / phone must not cause horizontal overflow (Task 5 browser check at 375 px).
4. Keyboard: Tab reaches target cells, tooltip opens on focus, Escape closes (Task 4 test `focus opens, Escape closes`).
5. A missed target with no target set on other stats: hint lists only targeted stats (Task 2 test `only targeted stats are listed`).

### Task 1: Importance fields
Files: `src/ui/state.ts`, `src/ui/TargetsForm.tsx`, `src/ui/NumField.tsx` (prop `emptyValue?: number`: on blur an empty field shows and reports it), i18n. Tests: `tests/ui/state.test.ts`, `tests/ui/forms.test.tsx`.
- [ ] Tests: `default importance is 1 for every stat`; `old saved weights fill with 1` (sanitizeInputs({weights:{crit:3}}).weights = {crit:3,haste:1,mastery:1,vers:1}); `importance fields show 1 and are labelled Importance`; `an emptied importance field shows 1 again on blur`; `explanation text is shown`.
- [ ] RED, implement, GREEN, `npm test`, commit `ui: importance fields prefilled with 1 and explained`.

### Task 2: Miss hint
Files: `src/ui/Results.tsx` (`missedStats(result, targets, threshold=0.5): {stat, dev}[]` exported), i18n. Test: `tests/ui/results.test.tsx`.
- [ ] Tests: `missedStats lists targeted stats missed by more than 0.5`; `only targeted stats are listed`; `hint names the missed stat and suggests raising its importance`; `no hint when every target is within 0.5`.
- [ ] RED, implement, GREEN, `npm test`, commit `ui: say which targets were missed and how importance helps`.

### Task 3: Item info for the tooltip
Files: `src/core/candidates.ts` (export `wornItemInfo(it: SimcItem, data): { rating: StatVector | null; pair: [Stat, Stat] | null; gems: GemDef[]; enchant: EnchantDef | null }` from the same resolution as `equippedRating`), `src/ui/compare.ts` (`CompareCell` gains `rating: StatVector | null; gems: {name: string}[]; enchant: string | null; source: string | null; crafted: [Stat,Stat] | null; tier: boolean; catalyzed: boolean; total: StatVector | null` = item + gems + enchant). Test: `tests/ui/compare.test.ts`, `tests/core/candidates.test.ts`.
- [ ] Tests: `worn info rates a redirected catalysed piece from its base item`; `cells carry ratings, gems and enchant`; `unknown worn item has no stat lines` (rating null, total null).
- [ ] RED, implement, GREEN, `npm test`, commit `ui: per-item stats for the comparison cells`.

### Task 4: Tooltip
Files: create `src/ui/ItemTooltip.tsx`; modify `src/ui/GearCompare.tsx` (cells become `<button type="button">` in the target doll, hover-only spans in the now doll; open on hover / focus / click, Escape closes; `aria-describedby` → `role="tooltip"`), CSS, i18n. Test: `tests/ui/gearCompare.test.tsx`.
- [ ] Tests: `hover shows name, ilvl and ratings` ("+201 Critical Strike" style lines); `target tooltip compares with the worn item` (diff "+54" green / "−30" red classes); `focus opens, Escape closes`; `no compare block without a profile`; Ukrainian long stat names.
- [ ] RED, implement, GREEN, `npm test`, commit `ui: game-style item tooltip with compare in the dolls`.

### Task 5: Two-column layout + browser check
Files: `src/ui/App.tsx` (wrap forms in `.col-settings`, SolvePanel results in `.col-results`; SolvePanel split so the locked list/picker sits left and Find gear + results right), `src/ui/SolvePanel.tsx`, `src/ui/app.css` (`@media (min-width: 1100px)` grid `420px 1fr`, `.app` max-width 1500px, right column `position: sticky; top: 12px; max-height: calc(100vh - 24px); overflow:auto`). Test: `tests/ui/App.test.tsx` (`settings and results are separate columns`).
- [ ] Test RED, implement, GREEN, `npm test`, `npm run build`.
- [ ] Browser: EN 1600 px + UA 375 px, golden Holy Paladin export, crit 30: two columns, tooltip lines match game numbers (legs +201 crit), compare diff shown, no overflow at 375 px, importance shows 1.
- [ ] Commit `ui: two-column layout on wide screens`.

### Task 6: Final
- [ ] `npm test`, `npx tsc --noEmit`, `npm run build`; `git diff main --stat -- public/data tests/golden` empty; whole-branch review.
