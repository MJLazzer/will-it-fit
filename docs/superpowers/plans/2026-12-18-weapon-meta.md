# Weapon Meta Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Each spec gets weapons only in the categories the season's top M+ players wear (Holy Paladin: one-hander + shield).

**Architecture:** The data build reads mythicstats.com per spec (murlok.io as fallback), turns its main-hand / off-hand rows
into category shares and stores them on the spec in season.json. `buildProblem` drops weapon candidates outside the meta
before solving, keeping locked items and falling back to the game rules for a hand that would be left empty.

**Tech Stack:** TypeScript, Vite, Vitest, node fetch in the data pipeline (`scripts/data`).

**Spec:** docs/specs/2026-12-18-weapon-meta-design.md

## Global Constraints

- Categories, not weapon types. Main hand: `one_hand` | `two_hand`. Off hand: `shield` | `held` | `weapon`.
- A category is in the meta when its share is at least 10% (`META_MIN_SHARE = 0.1`).
- mythicstats `https://mythicstats.com/spec/<spec>-<class>` first; murlok `https://murlok.io/<class>/<spec>/m+` when
  mythicstats fails or has no weapon rows. Slugs: lower case, spaces → `-` (Beast Mastery Hunter → `beast-mastery-hunter`).
- A locked item is always allowed. A spec without meta keeps the game rules. A failed page is a warning, never a failed build.
- UI line, muted, under the results: EN `Weapons follow what top M+ players wear ({source}, {date}).`,
  UK `Зброя — як у топ-гравців M+ ({source}, {date}).`; source `mythicstats.com` or `murlok.io`.
- Work on main; no push without the user's "Push and deploy".

## Review Focus

1. Titan's Grip Fury: two-handers fill both hands; a two-hander in the off hand counts as `weapon`, not as `two_hand`.
2. Dual-wield specs: a one-hander in the off hand is `weapon`; the meta must not empty the off hand.
3. Meta allows only `two_hand` but the pool has none (M+ only, low level): the main hand falls back to the game rules.
4. Bags mode with no meta-category item in the bags: the set is still possible (fallback per hand).
5. A locked held-in-off-hand item for Holy Paladin stays locked and is worn.

---

### Task 1: Read the meta pages

**Files:**
- Create: `scripts/data/extract-meta.ts`
- Create: `tests/fixtures/meta/mythicstats-holy-paladin.html`, `tests/fixtures/meta/murlok-holy-paladin.html` (trimmed
  real excerpts: the gear section only, saved from the live pages)
- Test: `tests/scripts/extractMeta.test.ts`

**Interfaces:**
- Produces, in `src/core/types.ts`:
  `export interface WeaponMeta { source: 'mythicstats' | 'murlok'; date: string; mainHand: Partial<Record<'one_hand' | 'two_hand', number>>; offHand: Partial<Record<'shield' | 'held' | 'weapon', number>>; }`
  and `weaponMeta?: WeaponMeta` on `SpecDef`.
- Produces, in `scripts/data/extract-meta.ts`:
  - `parseMythicstats(html: string): { mainHand: { id: number; share: number }[]; offHand: { id: number; share: number }[] } | null`
    (rows after the `Main-hand` / `Off-hand` labels: item id then `NN.N%`; null when both rows are missing)
  - `parseMurlok(html: string): { mainHand: { name: string; count: number }[]; offHand: { name: string; count: number }[] } | null`
    (rows after `Main Hand` / `Off Hand`: name, optional `Craft`, count; names HTML-unescaped)
  - `weaponMetaFrom(rows, items: ItemDef[], spec: SpecDef, source, date): WeaponMeta | null` — sums shares by category
    (`two_hand` slot → `two_hand`, else `one_hand`; off hand: `shield`, `held_in_off_hand` → `held`, any weapon → `weapon`;
    a two-hander in the off-hand row → `weapon`), normalises each hand to 1, skips unknown items, null when no row matched.

- [ ] **Step 1: Write the failing tests** on the fixtures:
  - `parseMythicstats` Holy: mainHand[0] `{ id: 268211, share: 0.895 }`; offHand[0] `{ id: 268196, share: 0.556 }`.
  - `parseMurlok` Holy: mainHand[0] `{ name: 'Baleful Hexblade', count: 38 }`; offHand has `{ name: "Spellbreaker's Rebuke", count: 3 }`.
  - `weaponMetaFrom` on the Holy mythicstats rows with the real season data: `mainHand.one_hand` ≈ 1, no `two_hand`;
    `offHand.shield` ≈ 1, no `held`.
  - a Titan's Grip row set (two two-handers in main and off rows) → `mainHand.two_hand` 1, `offHand.weapon` 1.
  - both parsers return null on `<html></html>`.
- [ ] **Step 2: Run** `npx vitest run tests/scripts/extractMeta.test.ts` — Expected: FAIL (module missing).
- [ ] **Step 3: Implement** the three functions and the types.
- [ ] **Step 4: Run** the same command — Expected: PASS.
- [ ] **Step 5: Commit** `data: read weapon meta from mythicstats / murlok pages`.

### Task 2: Apply the meta to the candidates

**Files:**
- Create: `src/core/weaponMeta.ts`
- Modify: `src/ui/problem.ts` (`buildProblem`, after locks are resolved, before the problem is assembled)
- Test: `tests/core/weaponMeta.test.ts`, one case in `tests/ui/problem.test.ts`

**Interfaces:**
- Consumes: `WeaponMeta`, `SpecDef.weaponMeta` (Task 1); `candidateGroups` (`src/solver/model.ts`).
- Produces: `export const META_MIN_SHARE = 0.1;`
  `export function applyWeaponMeta(candidates: Candidate[], spec: SpecDef, keep: (c: Candidate) => boolean): Candidate[]`
  — drops a weapon candidate when none of its hands' categories reach `META_MIN_SHARE`, unless `keep(c)` (locked).
  Per hand fallback: if after dropping the main-hand group is empty, or the off-hand group is empty while no two-hander
  is left for a non-Titan's-Grip spec, that hand's candidates are restored.

- [ ] **Step 1: Write the failing tests:**
  - Holy meta (one_hand 1, shield 1): a held item and a two-hander are dropped, a 1H sword and a shield stay.
  - the same with `keep` true for the held item: it stays.
  - meta two_hand only, pool has no two-hander: one-handers and off hands stay (fallback).
  - dual wield meta (one_hand 1, weapon 1): one-handers stay for both hands.
  - spec without `weaponMeta`: input returned unchanged.
  - `buildProblem` for Holy with a held item locked in off hand keeps the lock (`droppedLocks` empty).
- [ ] **Step 2: Run** `npx vitest run tests/core/weaponMeta.test.ts tests/ui/problem.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implement** `applyWeaponMeta`; call it in `buildProblem` with `keep` = the candidate matches a lock.
- [ ] **Step 4: Run** the same — Expected: PASS; then `npm test` — Expected: all pass.
- [ ] **Step 5: Commit** `solver: pick weapons in the categories top players wear`.

### Task 3: Fetch in the data build, show the source, refresh data

**Files:**
- Modify: `scripts/data/build.ts` (per spec: `cachedText('meta/mythicstats-<slug>.html', …)`, on error or null try murlok,
  on both failing print a warning; set `spec.weaponMeta`; print `weapon meta: N specs (mythicstats M, murlok K), missing: …`)
- Modify: `scripts/data/validate.ts` if it rejects unknown spec fields
- Modify: `src/ui/Results.tsx`, `src/i18n/en.ts`, `src/i18n/uk.ts` (key `weaponMetaNote`)
- Modify: `public/data/midnight-s2/season.json` (regenerated), `docs/data-sources.md` (one paragraph on the two sites)
- Test: `tests/ui/results.test.tsx`

- [ ] **Step 1: Write the failing test:** Results with a spec carrying `weaponMeta { source: 'mythicstats', date: '2026-12-18' }`
  shows `Weapons follow what top M+ players wear (mythicstats.com, 2026-12-18).`; without it, no such line.
- [ ] **Step 2: Run** `npx vitest run tests/ui/results.test.tsx` — Expected: FAIL.
- [ ] **Step 3: Implement** the note and the build wiring.
- [ ] **Step 4: Run** `npm run data -- --refresh` (background, network) — Expected: the meta line lists most specs;
  Holy Paladin `one_hand` + `shield`. Then `npm test` and `npx tsc --noEmit` — Expected: all pass.
- [ ] **Step 5: Commit** `data: weapon meta per spec from mythicstats (murlok fallback); note under results`.

### Task 4: Check the real cases

- [ ] Re-solve the user's link (Holy, M+ only, 5 sparks) and the earlier Holy all-sources case in a scratch test:
  Expected: off hand is a shield in both, no two-hander.
- [ ] Browser check on `npm run build` + preview: the note shows; the set has a shield.
- [ ] Ask the user "Push and deploy?".
