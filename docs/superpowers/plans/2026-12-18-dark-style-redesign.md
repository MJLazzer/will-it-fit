# Dark Style Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Restyle "Will it fit?" as a dark murlok.io-like site (style C) with Wowhead item icons, quality colours, a class-coloured accent and stat bars, without changing any number.

**Architecture:** The data build adds `icon` and `quality` to every item; candidates carry them; one `ItemIcon` component renders a Wowhead image with a placeholder fallback. All colours live in one TS theme module (class accents, quality colours, contrast helpers) and reach CSS through custom properties set on the app root. `app.css` is rewritten dark-only.

**Tech Stack:** Vite 8, React 19, TypeScript 7, Vitest 5 + Testing Library (jsdom). No new npm dependencies. Fonts from Google Fonts.

**Spec:** `docs/specs/2026-12-18-dark-style-redesign-design.md`; visual reference `docs/specs/2026-12-18-dark-style-mockup.html` (card C).

## Global Constraints

- No number on screen and no value in `season.json` other than the new `icon`/`quality` keys may change; `tests/golden/` must pass untouched.
- Icon URL: `https://wow.zamimg.com/images/wow/icons/medium/<icon>.jpg`.
- Fonts: Unbounded 700/800 (headings, uppercase), Manrope 400/600/700/800 (body), Google Fonts, `display=swap`.
- Colours: page `#050506`, card `#111114`, card border `#1e1e24`, input fill `#0b0b0d`, muted text `#8d8d98`, no-spec accent `#2fe39a`.
- Stat colours: crit `#c34dff`, haste `#ff8a1f`, mastery `#ffffff`, vers `#3bd5ff`.
- Quality colours: 0 `#9d9d9d`, 1 `#ffffff`, 2 `#1eff00`, 3 `#0070dd`, 4 `#a335ee`, 5 `#ff8000`, 6 `#e6cc80`, 7 `#00ccff`.
- Class colours by classId: 1 `#C69B6D`, 2 `#F48CBA`, 3 `#AAD372`, 4 `#FFF468`, 5 `#FFFFFF`, 6 `#C41E3A`, 7 `#0070DD`, 8 `#3FC7EB`, 9 `#8788EE`, 10 `#00FF98`, 11 `#FF7C0A`, 12 `#A330C9`, 13 `#33937F`.
- Contrast: WCAG AA 4.5:1 for every text colour on its background; icon borders use the exact quality colour.
- Dark only: `color-scheme: dark`; no `prefers-color-scheme` blocks.
- No hero art, no murlok.io name, logo, wording or assets.
- Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Work stays on branch `redesign/dark-style`; do not push.

## Review Focus

1. Wowhead blocked or offline: every icon becomes a quality-coloured placeholder, names and rows unchanged (Task 3 test `falls back to a placeholder on image error`).
2. No spec chosen, then switching between two classes: accent is green, then follows the class each time (Task 5 test `accent follows the chosen spec`).
3. A catalysed twin whose tier item is missing from `data.items`: icon is `''` and the placeholder shows, nothing throws (Task 3 test `twin without tier item def gets empty icon`).
4. All achieved and target values zero, or no targets at all: bars render at height 0, no NaN/Infinity (Task 4 test `barScale never returns zero`).
5. UA at 375 px: the wide uppercase Unbounded headings and the tab labels wrap without horizontal overflow (Task 5 browser check, `document.documentElement.scrollWidth <= 375`).

---

### Task 1: Item icon and quality in the data

**Files:**
- Modify: `src/core/types.ts` (ItemDef), `scripts/data/sources/raidbots.ts` (RbItem), `scripts/data/extract-items.ts`, `src/data/validate.ts`, `tests/fixtures/season.min.json`, any test file whose ItemDef literals no longer type-check (`npx tsc --noEmit` lists them), `public/data/midnight-s2/season.json` (regenerated)
- Test: `tests/scripts/validate.test.ts`

**Interfaces:**
- Produces: `ItemDef.icon: string` (bare icon file name, `''` when the source has none) and `ItemDef.quality: number` (integer 0–8).

- [ ] **Step 1: Write failing validator tests** in `tests/scripts/validate.test.ts`: `rejects an item without icon` (delete `icon` from a copy of the minimal fixture's first item → errors contain `icon`), `rejects a non-integer quality` (`quality: 'epic'` → errors contain `quality`), `accepts an empty icon` (`icon: ''` → no error mentioning `icon`).
- [ ] **Step 2: Run** `npx vitest run tests/scripts/validate.test.ts` — expected: the new tests FAIL.
- [ ] **Step 3: Implement.** Add `icon: string; quality: number;` to `ItemDef`; `icon?: string` to `RbItem`; in `extract-items.ts` push `icon: it.icon ?? '', quality: it.quality`; in `src/data/validate.ts` error `${w}: icon not a string` and `${w}: bad quality` (must be integer 0–8). Add `icon`/`quality` to each item in `tests/fixtures/season.min.json` and to ItemDef literals in tests until `npx tsc --noEmit` is clean.
- [ ] **Step 4: Run** `npx vitest run tests/scripts/validate.test.ts` — expected: PASS.
- [ ] **Step 5: Regenerate and diff.** Copy `public/data/midnight-s2/season.json` to the scratchpad, run `npm run data` (uses `scripts/data/.cache/`, no network). Then compare with a Node one-off: parse both, delete `icon` and `quality` from every new item, `JSON.stringify` must be equal; every new item must have `typeof icon === 'string'` and integer `quality`; print the count of items with `icon === ''` (expected 0). If the stripped files differ, stop and report — do not commit.
- [ ] **Step 6: Run the whole suite** `npm test` — expected: all pass (golden included).
- [ ] **Step 7: Commit** `data: item icon and quality from Raidbots`.

### Task 2: Theme module (colours and contrast)

**Files:**
- Create: `src/ui/theme.ts`
- Replace: `tests/ui/contrast.test.ts` (the old one parses light/dark `:root` blocks that Task 5 removes) with `tests/ui/theme.test.ts`

**Interfaces:**
- Produces:
  - `CLASS_COLORS: Record<number, string>`, `QUALITY_COLORS: Record<number, string>`, `STAT_COLORS: Record<Stat, string>`, `BG = '#050506'`, `CARD = '#111114'`, `DEFAULT_ACCENT = '#2fe39a'` (values from Global Constraints).
  - `contrast(a: string, b: string): number` (WCAG ratio, `#rrggbb`).
  - `readableOn(color: string, bg: string, min = 4.5): string` — returns `color` if it already passes, else `color` mixed with white in steps of 5 % until it passes.
  - `accentVars(classId: number | null): { '--accent': string; '--accent-fg': string; '--accent-text': string }` — accent = class colour or default; `--accent-fg` = `#000000` or `#ffffff`, whichever contrasts more with the accent; `--accent-text` = `readableOn(accent, CARD)`.
  - `qualityColor(q: number): string` (unknown → quality 1 colour) and `qualityText(q: number): string` = `readableOn(qualityColor(q), CARD)`.

- [ ] **Step 1: Write failing tests** `tests/ui/theme.test.ts`: `contrast('#000000', '#ffffff')` ≈ 21; for every classId 1–13 and `null`: `contrast(accent, accent-fg) >= 4.5` and `contrast(accent-text, CARD) >= 4.5` and `contrast(accent-text, BG) >= 4.5`; `accentVars(null)['--accent'] === '#2fe39a'`; `accentVars(11)['--accent'] === '#FF7C0A'`; for qualities 0–7: `contrast(qualityText(q), CARD) >= 4.5`; `qualityColor(4) === '#a335ee'`; `qualityText(1) === '#ffffff'` (already passes, unchanged); `qualityText(3) !== '#0070dd'` and `qualityText(4) !== '#a335ee'` (both below 4.5:1 on `#111114`, so lightened); `qualityColor(99) === '#ffffff'`; every STAT_COLORS value `>= 4.5` on CARD.
- [ ] **Step 2: Run** `npx vitest run tests/ui/theme.test.ts` — expected: FAIL (module missing).
- [ ] **Step 3: Implement** `src/ui/theme.ts` per the Interfaces block; delete `tests/ui/contrast.test.ts`.
- [ ] **Step 4: Run** `npx vitest run tests/ui/theme.test.ts` — expected: PASS.
- [ ] **Step 5: Commit** `ui: theme colours with contrast-checked accent and quality text`.

### Task 3: Item icons on candidates, picks and locks

**Files:**
- Create: `src/ui/ItemIcon.tsx`
- Modify: `src/solver/model.ts` (Candidate), `src/core/candidates.ts` (`build`), `tests/solver/fixtures.ts` (`cand` defaults `icon: 'inv_misc_questionmark', quality: 4`), `src/ui/problem.ts` (`lockLabel`), `src/ui/Results.tsx` (`PickRow`), `src/ui/SolvePanel.tsx` (`LockedItems`)
- Test: `tests/core/candidates.test.ts`, `tests/ui/itemIcon.test.tsx`, `tests/ui/results.test.tsx`, `tests/ui/solvePanel.test.tsx`

**Interfaces:**
- Consumes: `ItemDef.icon/quality` (Task 1), `qualityColor`, `qualityText` (Task 2).
- Produces:
  - `Candidate.icon: string`, `Candidate.quality: number`. A catalysed twin takes `icon`/`quality` from the `data.items` entry whose id is `data.catalyst.byClass[spec.classId][slot].itemId`; `''`/the item's own quality if that entry is missing.
  - `iconUrl(icon: string): string | null` in `ItemIcon.tsx` — `null` for `''`, else the Wowhead medium URL.
  - `<ItemIcon icon={string} quality={number} />` — `<img className="item-icon" alt="" loading="lazy" width={36} height={36}>` with `style={{ '--q': qualityColor(quality) }}`; when `iconUrl` is null or the image fires `error`, renders `<span className="item-icon placeholder" data-testid="icon-placeholder">` with the same size and `--q`.
  - `lockLabel(...)` returns `{ name, catalyzed, icon, quality }` (wishlist: from the item; bag: from the item def matching the profile item's `itemId`, else `''`/1).

- [ ] **Step 1: Write failing tests.**
  - `candidates.test.ts`: `candidate carries icon and quality` (fixture item → `icon`/`quality` equal the item's); `catalysed twin shows the tier item's icon`; `twin without tier item def gets empty icon` (remove the tier item from a data copy → twin `icon === ''`, no throw).
  - `itemIcon.test.tsx`: `renders the Wowhead medium URL` (`src` ends `/icons/medium/inv_x.jpg`); `empty icon renders the placeholder`; `falls back to a placeholder on image error` (`fireEvent.error(img)` → `icon-placeholder` present).
  - `results.test.tsx`: `each pick row shows an icon` (4 rows → 4 `.item-icon`); `item name uses the quality text colour` (name element style `color` equals `qualityText(4)` as rgb).
  - `solvePanel.test.tsx`: `locked list shows the item icon`.
- [ ] **Step 2: Run** `npx vitest run tests/core/candidates.test.ts tests/ui` — expected: the new tests FAIL.
- [ ] **Step 3: Implement** the Interfaces block. In `PickRow`, the item cell becomes icon + name (`style={{ color: qualityText(c.quality) }}`) + existing badge/craft hint; keep `data-testid="pick-row"` and every existing column.
- [ ] **Step 4: Run** `npm test` and `npx tsc --noEmit` — expected: all pass, no type errors.
- [ ] **Step 5: Commit** `ui: Wowhead item icons with quality colours on picks and locks`.

### Task 4: Stat bars

**Files:**
- Create: `src/ui/StatBars.tsx`
- Modify: `src/ui/Results.tsx` (render `<StatBars>` above the stats table)
- Test: `tests/ui/statBars.test.tsx`

**Interfaces:**
- Consumes: `STAT_COLORS` (Task 2).
- Produces:
  - `barScale(values: StatVector, targets: Partial<StatVector>): number` = `max(1e-9, ...all values, ...numeric targets) * 1.15`.
  - `<StatBars values={StatVector} targets={Partial<StatVector>} lang={Lang} />` — `aria-hidden="true"` container `.stat-bars`; per stat in `STATS` order a `.bar` with `--c` = stat colour, a `.fill` of height `value/scale*100%`, a `.tgt` tick at `bottom: target/scale*100%` only when the target is a number, and a label `30.12%` + translated stat name.
  - Results passes `values = result.percents[inputs.column]`, `targets = inputs.targets`.

- [ ] **Step 1: Write failing tests:** `barScale never returns zero` (all zeros, no targets → `> 0`); `scale is 1.15 × the largest value or target` (`{crit:30,haste:20,mastery:40,vers:5}`, `{mastery:50}` → `57.5`); `renders four bars in STATS order`; `stat without target has no tick` (targets `{crit:30}` → one `.tgt`); `labels use two decimals` (`30.12%`); `bars are hidden from screen readers`.
- [ ] **Step 2: Run** `npx vitest run tests/ui/statBars.test.tsx` — expected: FAIL.
- [ ] **Step 3: Implement** per the Interfaces block; add it to `Results` above the stats `.table-wrap`.
- [ ] **Step 4: Run** `npm test` — expected: all pass.
- [ ] **Step 5: Commit** `ui: stat bars with target ticks above the stats table`.

### Task 5: Dark theme, fonts and class accent

**Files:**
- Modify: `index.html` (font `preconnect` to `fonts.googleapis.com` and `fonts.gstatic.com` + stylesheet `https://fonts.googleapis.com/css2?family=Unbounded:wght@700;800&family=Manrope:wght@400;600;700;800&display=swap`; `<meta name="color-scheme" content="dark">`), `src/ui/app.css` (rewrite), `src/ui/App.tsx` (accent vars on `.app`)
- Test: `tests/ui/App.test.tsx`, `tests/ui/theme.test.ts`

**Interfaces:**
- Consumes: `accentVars` (Task 2); `.item-icon`, `.placeholder`, `.stat-bars`, `.bar`, `.fill`, `.tgt` class names (Tasks 3–4).
- Produces: `.app` root carries `style={accentVars(classId)}` where `classId = data.specs.find(s => s.id === inputs.specId)?.classId ?? null` (null while loading).

- [ ] **Step 1: Write failing tests.** `App.test.tsx`: `accent follows the chosen spec` (render with data; no spec → `.app` style `--accent` is `#2fe39a`; choose a Druid spec → `#FF7C0A`; choose a Paladin spec → `#F48CBA`). `theme.test.ts`: `app.css is dark only` (reads `src/ui/app.css`: contains `color-scheme: dark`, no `prefers-color-scheme`); `accent-filled controls use --accent-fg` (rules for `button.active`, `button.primary`, `.badge` contain `background: var(--accent)` and `color: var(--accent-fg)`).
- [ ] **Step 2: Run** `npx vitest run tests/ui/App.test.tsx tests/ui/theme.test.ts` — expected: the new tests FAIL.
- [ ] **Step 3: Implement.** Set the accent vars in `App`. Rewrite `app.css` to card C of the mockup using the Global Constraints colours: body Manrope on `#050506`; `h1`, `h2`, `.panel > h2`, `button.primary` in Unbounded uppercase; `.panel` = card (`#111114`, 1 px `#1e1e24`, radius 14 px); header with an accent radial-gradient glow (CSS only); tabs and column toggle as pills, active = accent fill; inputs `#0b0b0d` with accent focus ring; `.item-icon` 36 px (28 px under 600 px), radius 8 px, `border: 2px solid var(--q)`; placeholder = same box with `background: color-mix(in srgb, var(--q) 25%, #111114)`; `.stat-bars` as in the mockup; deviation classes re-tuned so each passes 4.5:1 on `#111114`; keep every existing class name used by components and the phone card layout. Keep `--accent-text` for accent-coloured text (badges outline, links).
- [ ] **Step 4: Run** `npm test` and `npm run build` — expected: all pass, build succeeds.
- [ ] **Step 5: Browser check** (`npm run dev`, then the browser): EN and UA; widths 1280 and 375; wishlist and bag mode (paste `tests/golden/holy-paladin.simc.txt`); solve Holy Paladin (crit target 30) and Guardian Druid. Expected: icons load; accent pink then orange; `document.documentElement.scrollWidth <= window.innerWidth` at 375 px; with network to `wow.zamimg.com` blocked (devtools request blocking) every icon shows the placeholder and rows keep their layout; the Holy Paladin crit result still reads `30.00%`. Save screenshots of the four combinations.
- [ ] **Step 6: Commit** `ui: dark theme with Unbounded/Manrope and class-coloured accent`.

### Task 6: Final check

- [ ] **Step 1:** `npm test`, `npx tsc --noEmit`, `npm run build` — all green; report the test count.
- [ ] **Step 2:** `git diff main --stat -- public/data` shows only `season.json`; re-run the Task 1 strip-and-compare against `main`'s `season.json` — equal.
- [ ] **Step 3:** Update `docs/data-sources.md` with one line: item `icon`/`quality` come from Raidbots `equippable-items.json`; icons are hot-linked from Wowhead's image server. Commit `docs: note item icon source`.
