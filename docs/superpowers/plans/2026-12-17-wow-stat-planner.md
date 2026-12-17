# WoW Stat Planner Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A static website where a WoW retail player enters target secondary-stat percentages and gets the gear set (season loot or own bags) whose percentages are closest to the targets.

**Architecture:** A Node data pipeline, run once per patch, writes versioned JSON into `public/data/`. The browser app loads it, turns the user's inputs into a mixed-integer program, solves it with HiGHS (WASM), and recomputes the final percentages with the exact stat formula. There is no server.

**Tech Stack:** TypeScript (strict), Vite, React 19, Vitest, `highs` (npm, HiGHS WASM), Node 20+ for scripts.

**Spec:** `docs/specs/2026-12-17-wow-stat-planner-design.md` (in Ukrainian). Read it before any task.

## Global Constraints

- Percentages are the primary unit everywhere in the UI. Rating is never shown as a headline value.
- Two percentage columns: "no buffs" and "with buffs". The target applies to one of them, default "with buffs".
- Objective: minimise the weighted sum of |final % − target %| over targeted stats only. Item level is NOT in the objective.
- Default: 4-piece tier set required (toggle "ignore set"). At most 2 embellishments. Unique items at most once. 2 rings, 2 trinkets.
- Catalyst never applies to neck, finger, trinket. Weapons: as `catalyst.json` says (verify in Task 2).
- Bag mode: items at their current item level; no upgrades.
- Wishlist: item level = min(chosen level, source max). The "count Great Vault" toggle (default on) lets M+/delve items reach vault level; their source then reads "Great Vault (M+ / Delves)".
- With buffs on, the solver picks one flask and one food. The user can lock specific ones. Raid buffs are always applied in the "with buffs" column.
- Sockets: an item's own sockets plus 1 addable socket on slots listed in `socketAddableSlots`. The result marks added sockets.
- UI language: English by default, switch to Ukrainian, choice kept in localStorage. Item names in English.
- Data version (patch, date) always visible. Yellow warning if `generatedAt` is older than 45 days.
- PvE only. No backend. Blizzard API credentials come only from env vars `BLIZZARD_CLIENT_ID` / `BLIZZARD_CLIENT_SECRET`. Never commit them.
- Final displayed percentages must match the in-game character sheet (no buffs) within 0.01 percentage points.

## Review Focus

1. **Unreachable targets or an empty slot** (no off-hand candidate, all items locked out): show the closest set and per-stat shortfall, or a clear "no valid set" message. Never crash. Test in Task 6.
2. **SimC export with unknown or old items, or a different spec than the data has**: skip those items, list them under "ignored items", and still solve. Test in Task 7.
3. **Solver runs long on a big wishlist**: 10 s time limit, return the best set found and mark it "may not be optimal". Test in Task 6.
4. **Weapon rules**: two-hand-only specs, dual-wield specs, Fury Titan's Grip (two two-handers). Candidates and constraints come from `SpecDef.weapons`. Test in Task 6.
5. **Duplicate unique items in bags** (two copies of the same unique ring): only one can be equipped. Test in Task 6.

---

## File Structure

```
package.json, tsconfig.json, vite.config.ts, index.html
src/core/types.ts            all shared types (Task 1)
src/core/stats.ts            rating→%, DR, base/passives/race/buffs (Task 3)
src/core/itemRating.ts       item rating at an item level (Task 3)
src/core/talents.ts          loadout string decoder → stat talents (Task 4)
src/core/simc.ts             SimC addon export parser (Task 5)
src/core/candidates.ts       wishlist + bag candidate generation (Task 7)
src/solver/model.ts          SolveProblem → CPLEX-LP text (Task 6)
src/solver/solve.ts          run HiGHS, decode, recompute exact % (Task 6)
src/data/load.ts             fetch + validate SeasonData (Task 3)
src/ui/...                   React app (Tasks 8–10)
src/i18n/en.ts, uk.ts, index.ts (Task 8)
scripts/data/*.ts            pipeline (Task 2)
public/data/<season>/*.json  generated data (Task 2)
tests/...                    mirrors src/
```

---

### Task 1: Project scaffold and shared types

**Files:**
- Create: `package.json`, `tsconfig.json`, `vite.config.ts`, `index.html`, `src/main.tsx`, `src/core/types.ts`, `.gitignore` (includes `.env`, `node_modules`, `dist`)
- Test: `tests/core/types.test.ts`

**Interfaces — Produces (`src/core/types.ts`):**
```ts
export type Stat = 'crit' | 'haste' | 'mastery' | 'vers';
export type StatVector = Record<Stat, number>;
export const STATS: Stat[];                       // ['crit','haste','mastery','vers']
export const zeroStats: () => StatVector;

export type Slot = 'head'|'neck'|'shoulder'|'back'|'chest'|'wrist'|'hands'|'waist'|'legs'|'feet'|'finger'|'trinket'|'main_hand'|'off_hand'|'two_hand';
export type Position = 'head'|'neck'|'shoulder'|'back'|'chest'|'wrist'|'hands'|'waist'|'legs'|'feet'|'finger1'|'finger2'|'trinket1'|'trinket2'|'main_hand'|'off_hand';
export type ArmorType = 'cloth'|'leather'|'mail'|'plate';
export type PrimaryStat = 'str'|'agi'|'int';

export interface ItemSource { kind: 'raid'|'dungeon'|'delve'|'crafted'|'pvp'|'other'; name: string; boss?: string; maxIlvl: number; vaultIlvl?: number; }
export interface ItemDef { id: number; name: string; slot: Slot; armorType: ArmorType | null; weaponType: string | null; primaryStats: PrimaryStat[]; alloc: Partial<StatVector>; sockets: number; uniqueGroup: string | null; embellished: boolean; tierSetId: number | null; sources: ItemSource[]; crafted: boolean; }
export interface Track { id: string; name: string; ilvls: number[]; }          // e.g. Hero 1/6..6/6
export interface ScalingTables { budget: Record<number, Record<string, number>>; crMultiplier: Record<number, Record<'armor'|'jewelry'|'trinket'|'weapon', number>>; slotBudgetKey: Record<Slot, string>; }
export interface DrBracket { fromPct: number; penalty: number; }               // penalty 0.1 = 10%
export interface SpecDef { id: number; classId: number; className: string; name: string; armorType: ArmorType; primaryStat: PrimaryStat; basePct: StatVector; masteryCoef: number; passivePct: Partial<StatVector>; passiveRatingMult: Partial<StatVector>; weapons: { twoHand: boolean; dualWield: boolean; titansGrip: boolean; offHandTypes: string[]; mainHandTypes: string[]; }; statTalents: { nodeId: number; perRankPct: Partial<StatVector>; perRankRatingMult?: Partial<StatVector>; }[]; }
export interface RaceDef { id: string; name: string; pct: Partial<StatVector>; ratingFlat: Partial<StatVector>; }
export interface BuffDef { id: number; kind: 'flask'|'food'|'raid'; name: string; rating: Partial<StatVector>; pct: Partial<StatVector>; }
export interface GemDef { id: number; name: string; rating: Partial<StatVector>; uniqueLimit: number | null; }
export interface EnchantDef { id: number; name: string; slot: Slot; rating: Partial<StatVector>; }
export interface CatalystDef { tierSlots: Slot[]; offpieceSlots: Slot[]; byClass: Record<number, Partial<Record<Slot, { itemId: number; name: string; alloc: Partial<StatVector>; isTier: boolean }>>>; }
export interface DataMeta { season: string; patch: string; generatedAt: string; maxLevel: number; }
export interface SeasonData { meta: DataMeta; items: ItemDef[]; tracks: Track[]; scaling: ScalingTables; ratingPerPct: StatVector; dr: DrBracket[]; specs: SpecDef[]; races: RaceDef[]; buffs: BuffDef[]; gems: GemDef[]; enchants: EnchantDef[]; catalyst: CatalystDef; socketAddableSlots: Slot[]; talentNodeOrder: Record<number, number[]>; }
```

- [ ] **Step 1:** `git init`; create the Vite React-TS project files and install `react`, `react-dom`, `highs`, plus dev `typescript`, `vite`, `@vitejs/plugin-react`, `vitest`, `@types/react`, `@types/react-dom`, `tsx`. Strict TS.
- [ ] **Step 2: Write the failing test** `tests/core/types.test.ts`: `STATS` equals `['crit','haste','mastery','vers']`; `zeroStats()` returns all four keys at 0 and a new object each call.
- [ ] **Step 3:** Run `npx vitest run tests/core/types.test.ts`. Expected: FAIL (module missing).
- [ ] **Step 4:** Implement `src/core/types.ts` as above.
- [ ] **Step 5:** Run the test, PASS; run `npx tsc --noEmit` and `npx vite build`, both succeed.
- [ ] **Step 6:** Commit `scaffold project and shared types`.

---

### Task 2: Data pipeline

This task decides where each field of `SeasonData` comes from, then generates it.

**Files:**
- Create: `docs/data-sources.md`, `scripts/data/build.ts`, `scripts/data/sources/*.ts` (one fetcher per source), `scripts/data/validate.ts`, `public/data/index.json`, `public/data/<season>/season.json`
- Test: `tests/scripts/validate.test.ts`

**Interfaces:**
- Consumes: `SeasonData` and the other types from Task 1.
- Produces: `public/data/index.json` = `{ current: string; seasons: { id: string; path: string }[] }`. Also `public/data/<season>/season.json` (one `SeasonData`), `validateSeasonData(d: unknown): { ok: true; data: SeasonData } | { ok: false; errors: string[] }` in `scripts/data/validate.ts`, re-exported for the app by Task 3. Run with `npm run data`.

- [ ] **Step 1: Source spike.** Write `docs/data-sources.md`: one row per `SeasonData` field with its source and the exact file or endpoint. Candidates to evaluate:
  - SimulationCraft generated data (`engine/dbc/generated/`): item data, rand prop points, combat rating multipliers, spec and race data, trait trees.
  - Blizzard Game Data API: journal instances and encounters for loot tables, item API.
  - Raidbots static data (`equippable-items.json`, `instances.json`): item stat allocations and sources. Check its terms before relying on it.

  The doc must confirm these game rules for the current season, with a source link for each:
  - the DR brackets (last known: 0–30% none, 30–39% 10%, 39–47% 20%, 47–54% 30%, 54–66% 40%, 66–126% 50%, applied to the rating-derived % before the mastery coefficient);
  - which slots the catalyst accepts (weapons?);
  - which slots can get an added socket;
  - whether the SimC addon export includes the bank.
- [ ] **Step 2: Write the failing test** `tests/scripts/validate.test.ts`. A minimal valid fixture `tests/fixtures/season.min.json` (1 spec, 1 race, 3 items, 1 track, a 1-entry scaling table) returns `ok: true`. The same fixture with an item whose `slot` is `'hat'` returns `ok: false` with an error naming that item id. With `dr` not sorted by `fromPct`: `ok: false`. With `catalyst.offpieceSlots` containing `'finger'`: `ok: false`.
- [ ] **Step 3:** Run it. Expected: FAIL.
- [ ] **Step 4:** Implement `validateSeasonData` (hand-written checks, no schema library).
- [ ] **Step 5:** Run it. Expected: PASS.
- [ ] **Step 6:** Implement the fetchers and `build.ts`. Read credentials from env; cache raw downloads in `scripts/data/.cache/` (gitignored). Filter items to the current season's sources, write `season.json` and `index.json`, and run `validateSeasonData` before writing, exiting non-zero on errors. Add `"data": "tsx scripts/data/build.ts"` to package.json.
- [ ] **Step 7:** Run `npm run data`. Expected: exits 0 and prints counts per slot. Every slot except `two_hand` has ≥1 item for each armour type. Spot-check 3 items against Wowhead tooltips at one item level and note them in `docs/data-sources.md`.
- [ ] **Step 8:** Commit `data pipeline and season data` (generated JSON included, cache excluded).

---

### Task 3: Stat engine and data loading

**Files:**
- Create: `src/core/stats.ts`, `src/core/itemRating.ts`, `src/data/load.ts`
- Test: `tests/core/stats.test.ts`, `tests/core/itemRating.test.ts`

**Interfaces:**
- Consumes: Task 1 types, `validateSeasonData` (Task 2).
- Produces:
  - `ratingToPct(stat: Stat, rating: number, data: Pick<SeasonData,'ratingPerPct'|'dr'>, masteryCoef: number): number`: rating-derived %, DR applied, mastery multiplied by `masteryCoef`.
  - `interface StatContext { spec: SpecDef; race: RaceDef; talentRanks: Record<number, number>; buffs: BuffDef[]; }`
  - `computePercents(rating: StatVector, ctx: StatContext, data: SeasonData): { noBuffs: StatVector; withBuffs: StatVector }`. `pct = basePct + passivePct + race.pct + talent pct + DR(rating × (1 + passive/talent rating mult) + race.ratingFlat)`. `withBuffs` adds buff `rating` before DR and buff `pct` after.
  - `itemRating(alloc: Partial<StatVector>, slot: Slot, ilvl: number, scaling: ScalingTables): StatVector`: `round(alloc × budget[ilvl][slotBudgetKey[slot]] × 1e-4 × crMultiplier[ilvl][kind])`, where kind comes from the slot (neck and finger → jewelry, trinket → trinket, weapon slots → weapon, rest → armor). Use the rounding Task 2 confirmed.
  - `loadSeason(): Promise<SeasonData>` (fetches `index.json` then the current season, validates, throws with the error list).

- [ ] **Step 1: Write the failing tests** with `ratingPerPct.crit = 700` and the DR table from Global Constraints:
  - `ratingToPct('crit', 700*30, …, 1)` → `30`;
  - `ratingToPct('crit', 700*40, …, 1)` → `30 + 9*0.9 + 1*0.8` = `38.9`;
  - `ratingToPct('mastery', 700*10, …, 2)` → `20`;
  - `ratingToPct(x, 0)` → `0`;
  - `computePercents` with basePct crit 5, race pct crit 1, rating crit 700*10, and a buff with crit rating 700*1 plus a buff with vers pct 3: crit noBuffs `16`, withBuffs `17`; vers noBuffs `0`, withBuffs `3`.
  - `itemRating` with a tiny scaling table: hand-computed values, including a jewelry slot using the jewelry multiplier.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement the three modules.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5:** Commit `stat engine`.

---

### Task 4: Talent loadout decoder

**Files:**
- Create: `src/core/talents.ts`
- Test: `tests/core/talents.test.ts`, fixture `tests/fixtures/talents/*.txt` (real loadout strings with known picks, collected from Wowhead's talent calculator)

**Interfaces:**
- Consumes: `SeasonData.talentNodeOrder`, `SpecDef.statTalents`.
- Produces: `decodeLoadout(str: string, nodeOrder: number[]): { specId: number; ranks: Record<number, number> }`, which throws `LoadoutError` on a bad version or a tree hash it cannot read. Also `statTalentRanks(ranks, spec): Record<number, number>`, filtered to `spec.statTalents` node ids.

- [ ] **Step 1: Write the failing tests.** For each fixture, check the decoded `specId` and the ranks of 2–3 named nodes, plus a garbage string → `LoadoutError`.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement Blizzard's loadout format: base64 with a custom alphabet and a bit stream read LSB-first. The header holds an 8-bit version, a 16-bit spec id and a 128-bit tree hash. Then, for each node in `nodeOrder`: isSelected; if selected, isPurchased; if purchased, isPartiallyRanked (+6-bit rank) and isChoiceNode (+2-bit choice index). A selected node that is not partially ranked has max rank; take max rank from the data. Document the bit layout in a comment with its source link.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5:** Commit `talent loadout decoder`.

---

### Task 5: SimC addon export parser

**Files:**
- Create: `src/core/simc.ts`
- Test: `tests/core/simc.test.ts`, fixtures `tests/fixtures/simc/*.txt` (at least: one normal export, one dual-wield, one with an empty bag section)

**Interfaces:**
- Produces:
  - `interface SimcItem { position: Position | 'bag'; slot: Slot; itemId: number; ilvl: number; name: string; bonusIds: number[]; gemIds: number[]; enchantId: number | null; }`
  - `interface SimcProfile { className: string; specName: string; race: string; level: number; talents: string | null; equipped: SimcItem[]; bags: SimcItem[]; warnings: string[]; }`
  - `parseSimc(text: string): SimcProfile`, which throws `SimcError` only when no class line is found.

- [ ] **Step 1: Write the failing tests.**
  - The normal fixture gives the expected class, spec, race and talents.
  - The equipped count is 16 (or 15 with a two-hander).
  - Equipped `head` has the expected id and an ilvl taken from the preceding `# Name (ilvl)` comment.
  - Bag items come from the `### Gear from Bags` section, each with a slot taken from its `# slot=` line.
  - A line with an unknown slot key is skipped and listed in `warnings`.
  - Empty text throws `SimcError`.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement it with a line-based parser. `finger1`/`finger2`/`trinket1`/`trinket2` map to their slot plus position. In bags, `finger1=` means slot `finger`.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5:** Commit `simc export parser`.

---

### Task 6: Solver

**Files:**
- Create: `src/solver/model.ts`, `src/solver/solve.ts`
- Test: `tests/solver/model.test.ts`, `tests/solver/solve.test.ts`

**Interfaces:**
- Consumes: Task 1 types, `computePercents` and `ratingToPct` (Task 3).
- Produces:
```ts
export interface Candidate { id: string; itemId: number; name: string; slot: Slot; ilvl: number; rating: StatVector; catalyzed: boolean; isTier: boolean; uniqueGroup: string | null; embellished: boolean; sockets: number; canAddSocket: boolean; sourceLabel: string; craftedStats?: [Stat, Stat]; weaponType: string | null; }
export interface SolveProblem { candidates: Candidate[]; gems: GemDef[]; enchants: EnchantDef[]; flasks: BuffDef[]; foods: BuffDef[]; raidBuffs: BuffDef[]; ctx: Omit<StatContext,'buffs'>; data: SeasonData; targets: Partial<StatVector>; weights: Partial<StatVector>; column: 'noBuffs'|'withBuffs'; requireSet: boolean; catalystCharges: number | null; locked: Partial<Record<Position, string>>; lockedFlask?: number; lockedFood?: number; }
export interface SolveResult { status: 'optimal'|'time_limit'|'infeasible'; picks: Partial<Record<Position, { candidate: Candidate; gems: GemDef[]; addedSocket: boolean; enchant: EnchantDef | null }>>; flask: BuffDef | null; food: BuffDef | null; percents: { noBuffs: StatVector; withBuffs: StatVector }; deviation: Partial<StatVector>; catalystUsed: number; avgIlvl: number; }
export function buildModel(p: SolveProblem): string;         // CPLEX LP text
export function solve(p: SolveProblem, opts?: { timeLimitSec?: number }): Promise<SolveResult>;   // default 10
```

**Model (not determined by the tests):**
- Binary `x[c,pos]` for each candidate and each position its slot allows. Each position gets ≤1 pick, and = 1 for every position the spec must fill. A `two_hand` pick fills `main_hand` and blocks `off_hand`, unless `titansGrip`. Allowed weapon types come from `SpecDef.weapons`.
- Each candidate is used at most once across positions. Each `uniqueGroup` at most 1. `Σ embellished ≤ 2`. If `requireSet`, `Σ isTier ≥ 4`. If `catalystCharges` is set, `Σ catalyzed ≤ catalystCharges`. Locked positions are fixed to 1.
- Integer `g[gem]` ≥ 0 with `Σ g ≤ Σ sockets·x + Σ addSock`. Binary `addSock[pos] ≤ Σ canAddSocket·x[·,pos]`. Respect `uniqueLimit`. Binary enchant variables, ≤1 per enchantable position, only when that position is filled. Binary flask and food choices, exactly 1 each when `column = 'withBuffs'`, else 0.
- `R_k` = linear sum of the rating from items, gems, enchants and consumables, with constants from race, passives and talents applied as in `computePercents`.
- Exact DR: split `R_k` into segment variables `z[k,j]` with `0 ≤ z[k,j] ≤ len_j·b[k,j]` and `z[k,j] ≥ len_j·b[k,j+1]` (binary `b` forces in-order fill). Then `pct_k = const_k + Σ z[k,j]·(1−penalty_j)·coef_k / ratingPerPct_k`.
- Deviation: `pct_k − t_k = u_k − v_k`, with `u, v ≥ 0`. Objective: `min Σ w_k(u_k+v_k)` over targeted stats only (default weight 1).
- After solving, recompute `percents` with `computePercents` from the picks and report `deviation = percents[column] − target`. Assert that the recomputed value matches the LP `pct_k` within 0.01; if not, throw.

- [ ] **Step 1: Write the failing tests** on small hand-built problems: 2–3 candidates per position, a fake `SeasonData` with `ratingPerPct` 700 for every stat, and the real DR table.
  - Picks the candidate pair that hits crit 30 exactly over a pair giving crit 31.
  - `requireSet` forces 4 tier candidates even when non-tier ones are closer.
  - `catalystCharges: 1` allows only one catalyzed pick.
  - Two candidates in the same `uniqueGroup` (Review Focus 5) are never both picked.
  - 3 embellished candidates → at most 2 picked.
  - A two-hand-only spec gets no off-hand. A Titan's Grip spec may pick two two-handers. A dual-wield spec fills both hands (Review Focus 4).
  - Unreachable target (crit 90) → status `optimal`, a closest set, `deviation.crit < 0` (Review Focus 1).
  - No candidate for a required position → status `infeasible`, no throw (Review Focus 1).
  - A target only reachable past the 30% DR threshold → recomputed % equals the LP % within 0.01.
  - Gems: with 1 socket and a crit gem that closes the gap, the gem is used. With `canAddSocket`, `addedSocket: true` when that helps.
  - `column: 'withBuffs'` → exactly one flask and one food chosen, and the locked flask is respected.
  - `timeLimitSec: 0.001` on a 40-candidates-per-position problem → status `time_limit` with picks present (Review Focus 3).
  - `buildModel` output contains no `NaN` and declares every binary in the `Binary` section.
- [ ] **Step 2:** Run `npx vitest run tests/solver`. Expected: FAIL.
- [ ] **Step 3:** Implement `buildModel` and `solve`. Load `highs` lazily; in the browser, pass `locateFile` pointing to the bundled `.wasm` (Vite `?url` import).
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5:** Commit `MILP solver`.

---

### Task 7: Candidate generation

**Files:**
- Create: `src/core/candidates.ts`
- Test: `tests/core/candidates.test.ts`

**Interfaces:**
- Consumes: `itemRating` (Task 3), `SimcProfile` (Task 5), `Candidate` (Task 6).
- Produces:
  - `interface WishlistSettings { level: number; countVault: boolean; }`
  - `wishlistCandidates(data: SeasonData, spec: SpecDef, s: WishlistSettings): Candidate[]`
  - `bagCandidates(data: SeasonData, spec: SpecDef, profile: SimcProfile): { candidates: Candidate[]; ignored: { name: string; itemId: number; reason: 'unknown_item'|'not_usable' }[] }`

**Rules:**
- Usable means the armour type matches the spec (cloth/leather/mail/plate; back, neck, finger and trinket are exempt), the primary stat matches, and the weapon type is allowed.
- Wishlist ilvl is `min(s.level, max source cap)`, where the source cap is `vaultIlvl` if `countVault` and present, else `maxIlvl`. The `sourceLabel` uses the source that gives the highest ilvl. Crafted items get one candidate per unordered pair of distinct stats (6) at `min(s.level, crafted max)`, with `craftedStats` set.
- Catalyst: for each usable item in `tierSlots ∪ offpieceSlots`, add a second candidate from `catalyst.byClass[spec.classId][slot]` at the same ilvl, with `catalyzed: true` and `isTier` from the data. In the wishlist, dedupe catalyst variants per (slot, ilvl), keeping the best `sourceLabel`.
- Bag: candidates come from `profile.equipped ∪ profile.bags` at their own `ilvl`. Unknown ids and unusable items go to `ignored` (Review Focus 2). Two copies of the same item get distinct candidate ids but share the `uniqueGroup` if the item is unique.

- [ ] **Step 1: Write the failing tests** on the Task 2 minimal fixture, extended as needed:
  - A plate item is excluded for a cloth spec.
  - Wishlist level above a dungeon item's `maxIlvl`: with `countVault` false → its `maxIlvl`; with `countVault` true → `vaultIlvl`, and the label says Great Vault.
  - A crafted item gives 6 candidates with distinct `craftedStats`.
  - A chest gives a catalyzed tier twin; a ring gives no twin.
  - A bag export with an unknown id puts it in `ignored` with `unknown_item`, and the rest still come back.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement it.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5:** Commit `candidate generation`.

---

### Task 8: App shell, i18n, data banner, persisted inputs

**Files:**
- Create: `src/ui/App.tsx`, `src/ui/DataBanner.tsx`, `src/ui/LangSwitch.tsx`, `src/ui/state.ts`, `src/i18n/index.ts`, `src/i18n/en.ts`, `src/i18n/uk.ts`
- Test: `tests/ui/state.test.ts`, `tests/i18n/i18n.test.ts`, `tests/ui/DataBanner.test.tsx` (add `@testing-library/react` and `jsdom`)

**Interfaces:**
- Produces:
  - `type Lang = 'en'|'uk'`. `t(key: keyof typeof en, lang: Lang): string`. `useLang(): [Lang, (l: Lang) => void]`, stored in localStorage key `wsp.lang`, default `'en'`.
  - `interface Inputs { mode: 'wishlist'|'bag'; specId: number|null; raceId: string|null; loadout: string|null; simcText: string|null; targets: Partial<StatVector>; weights: Partial<StatVector>; column: 'noBuffs'|'withBuffs'; requireSet: boolean; level: number|null; countVault: boolean; catalystCharges: number|null; locked: Partial<Record<Position,string>>; lockedFlask: number|null; lockedFood: number|null; }`
  - `defaultInputs(): Inputs` (column `withBuffs`, requireSet `true`, countVault `true`)
  - `encodeInputs(i: Inputs): string` / `decodeInputs(s: string): Inputs` (URL hash, base64url JSON, excluding `simcText`)
  - `saveInputs` / `loadInputs` (localStorage key `wsp.inputs`)

- [ ] **Step 1: Write the failing tests.**
  - `uk.ts` has exactly the same keys as `en.ts`.
  - `t` falls back to `en` when a key is missing.
  - `decodeInputs(encodeInputs(x))` deep-equals `x` minus `simcText`.
  - `decodeInputs('garbage')` returns `defaultInputs()`.
  - `DataBanner` with `generatedAt` 46 days ago shows the warning; with 10 days ago it shows only the version.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement. `App` loads data via `loadSeason`, shows a loading state and an error state that lists validation errors, has the mode tabs, and keeps `Inputs` in sync with the URL hash and localStorage.
- [ ] **Step 4:** Run. Expected: PASS. `npx vite build` succeeds.
- [ ] **Step 5:** Commit `app shell, i18n, persisted inputs`.

---

### Task 9: Input forms

**Files:**
- Create: `src/ui/CharacterForm.tsx` (spec, race, optional loadout or SimC paste), `src/ui/TargetsForm.tsx` (a % per stat, optional weight, column toggle), `src/ui/OptionsForm.tsx` (set toggle, level picker from `tracks`, vault toggle, catalyst charges, flask/food lock), `src/ui/BagImport.tsx`
- Test: `tests/ui/forms.test.tsx`

**Interfaces:**
- Consumes: `Inputs`, `SeasonData`, `parseSimc`, `decodeLoadout`.
- Produces: components taking `{ inputs: Inputs; data: SeasonData; onChange: (i: Inputs) => void }`.

**Rules:**
- Target fields accept 0–100 with up to 2 decimals, and an empty field means "no target". Show a "current %" hint next to each target when a SimC profile is present (equipped gear, via `computePercents`).
- Pasting SimC fills spec, race and loadout. If the SimC spec isn't in the data, show an error and keep the paste.
- A level picker labelled like "Hero 6/6 (ilvl N)" built from `tracks`.

- [ ] **Step 1: Write the failing tests.**
  - Typing `30` in the crit field calls `onChange` with `targets.crit = 30`.
  - Clearing it removes the key.
  - `101` shows a validation message and does not call `onChange`.
  - Pasting the Task 5 normal fixture sets `specId` and `raceId`.
  - The level picker lists each track's ilvls.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement. Every label comes from i18n.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5:** Commit `input forms`.

---

### Task 10: Solve flow and results view

**Files:**
- Create: `src/ui/Results.tsx`, `src/ui/useSolve.ts`
- Test: `tests/ui/results.test.tsx`

**Interfaces:**
- Consumes: `solve`, `wishlistCandidates`, `bagCandidates`, `computePercents`.
- Produces: `useSolve(inputs, data): { run(): void; running: boolean; result: SolveResult | null; ignored: …; error: string | null }`. It runs `solve` in a Web Worker (`src/solver/worker.ts`) so the UI stays responsive.

**Results show:**
- One row per position: item, ilvl, source, a "→ Catalyst" badge, for crafted items "craft with X / Y", gems (with "add socket"), enchant.
- Flask and food.
- A stats table with targets, no-buffs %, with-buffs %, and deviation, coloured by |deviation| (≤0.5 green, ≤2 yellow, else red).
- Catalyst charges used.
- Banners:
  - `time_limit` → "may not be optimal";
  - `infeasible` → a "no valid set" explanation;
  - a bag profile is present and the result's `avgIlvl` is below the equipped average → "this set is weaker than your current gear";
  - an "Ignored items" list (bag mode).
- Every position has a lock button that writes into `inputs.locked`.

- [ ] **Step 1: Write the failing tests** with a stubbed `SolveResult`:
  - The rows render.
  - The Catalyst badge appears for `catalyzed`.
  - The deviation colour classes apply.
  - The weaker-than-current banner shows when `avgIlvl` < equipped average.
  - The time-limit and infeasible banners show.
  - Clicking lock calls `onChange` with that position locked.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run the whole suite with `npx vitest run`. Expected: all PASS. `npx vite build` succeeds. `npx vite preview`: a manual wishlist run for one spec returns a result in under 10 s.
- [ ] **Step 5:** Commit `results view and solve flow`.

---

### Task 11: Golden check against the game

**Needs the user:** for 3 characters of different class, race and spec, the SimC addon export plus the four secondary percentages from the in-game character sheet, with no buffs, food or flask active.

**Files:**
- Create: `tests/golden/<name>.simc.txt`, `tests/golden/expected.json` (`{ [name]: StatVector }`), `tests/golden/golden.test.ts`

- [ ] **Step 1: Write the test.** For each character, parse the export, compute the equipped gear's rating (items via `itemRating`, plus gems and enchants from the export), decode talents, and call `computePercents(...).noBuffs`. Each stat must equal `expected.json` within 0.01.
- [ ] **Step 2:** Run it. Expected: PASS. If it fails, fix data or formulas (not the test), and note what was wrong in `docs/data-sources.md`.
- [ ] **Step 3:** Commit `golden check against character sheet`.

---

### Task 12: Publish on GitHub Pages

**Gate:** Creating the repository and pushing need the user's explicit "yes" at that moment. Do not push before Tasks 1–11 pass.

**Target:** GitHub account `MJLazzer`, public repository `wow-stat-planner` (free Pages needs a public repository). Site URL: `https://mjlazzer.github.io/wow-stat-planner/`.

**Files:**
- Modify: `vite.config.ts` (`base: '/wow-stat-planner/'`). Make `loadSeason` and the HiGHS `.wasm` URL resolve through `import.meta.env.BASE_URL`.
- Create: `.github/workflows/deploy.yml` (on push to `main`: `npm ci`, `npx vitest run`, `npx vite build`, then `actions/upload-pages-artifact` + `actions/deploy-pages`), `.github/workflows/data.yml` (manual `workflow_dispatch`: `npm run data` with `BLIZZARD_CLIENT_ID` / `BLIZZARD_CLIENT_SECRET` from repository secrets, then commit the updated `public/data/` to `main`), `docs/deploy.md` (how to add the two secrets, enable Pages with source "GitHub Actions", and run the data workflow after a patch).

- [ ] **Step 1:** Set the base path. Run `npx vite build && npx vite preview --base /wow-stat-planner/`, open `/wow-stat-planner/`. Expected: the data loads and a wishlist solve completes (no 404s for `season.json` or `.wasm` in the network log).
- [ ] **Step 2:** Add both workflows and `docs/deploy.md`. Commit `deploy to GitHub Pages`.
- [ ] **Step 3 (after user's yes):** Create the repository with `gh repo create MJLazzer/wow-stat-planner --public --source . --push`. The user adds the secrets and enables Pages as `docs/deploy.md` describes.
- [ ] **Step 4:** Watch the deploy run to green, open `https://mjlazzer.github.io/wow-stat-planner/`. Expected: the page loads in English, the language switch works, the data banner shows the version, and a wishlist solve returns a result.
