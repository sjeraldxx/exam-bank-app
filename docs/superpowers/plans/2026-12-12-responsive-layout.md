# Responsive Layout Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make every screen fill phone and iPad screens in portrait and landscape, adapting on rotation, without changing app behavior.

**Architecture:** CSS media queries in `src/styles.css` drive a side navigation rail and multi-column layouts; light wrapper markup gives the CSS hooks. One hook, `useWide()`, switches Bank to master–detail in wide mode. No state is keyed to layout, so rotation never remounts the quiz.

**Tech Stack:** Preact, Vite, Vitest + @testing-library/preact (jsdom), Playwright for screenshots.

**Spec:** `docs/superpowers/specs/2026-12-12-responsive-layout-design.md`

## Global Constraints
- Layout only: no changes to session/engine, scheduler, sync, store, OSCE logic.
- Rail mode: `(min-width: 900px), (orientation: landscape) and (max-height: 520px)`; labels hidden when `max-height: 420px`.
- Wide: `(min-width: 900px)`; content max width ~1100px.
- Landscape quiz: `(orientation: landscape) and (min-width: 640px)`; two panes only when the question has media or a case; otherwise one column max ~760px.
- Reading text max ~75ch; upright phone layout unchanged.
- Safe areas: `env(safe-area-inset-left/right/bottom)` respected in rail mode.
- Contrast stays ≥ 4.5:1 (scripts/contrast.py 0 failures).

## Review Focus
1. Rotating mid-question keeps the chosen answer and question index (Task 2 test).
2. Phone sideways with an image question: image, stem and options all reachable without the image covering the options (Task 5 screenshot check at 844×390).
3. Bank detail open, then rotate to narrow: the open question still shows (single pane) and Back returns to the list (Task 4 test).
4. Very small phone (360×640): no horizontal scroll, rail not triggered (Task 5 screenshot check).
5. Tab/rail never overlaps content or the sticky Start button (Task 5 screenshot check at all sizes).

---

### Task 1: `useWide` hook and navigation rail
**Files:** Create `src/ui/useMedia.ts`; Modify `src/app.tsx`, `src/styles.css`; Test `tests/ui/layout.test.tsx`
**Interfaces:** Produces `useMedia(query: string): boolean` and `useWide(): boolean` (= `useMedia('(min-width: 900px)')`), both subscribing to `matchMedia` change events and returning false when `matchMedia` is absent.

- [ ] Step 1: Failing tests: with a mocked `window.matchMedia` returning `matches: true` for `(min-width: 900px)`, a component using `useWide()` renders "wide"; firing the mock's change listener with `matches: false` re-renders "narrow"; with no `matchMedia`, returns false.
- [ ] Step 2: Run `npx vitest run tests/ui/layout.test.tsx` → FAIL (module missing).
- [ ] Step 3: Implement the hook. In `app.tsx`, also render the sync pill inside the nav (`.rail-foot`) so it shows in rail mode; CSS: rail mode media query turns `.tabbar` into a fixed left column (80px, safe-area aware), hides `.topbar`, gives `.page` left padding = rail width and removes the bottom padding; `.tab` stacks icon+label; labels hidden at `max-height: 420px`; `.page` max-width 1100px in wide.
- [ ] Step 4: Run full suite → PASS.
- [ ] Step 5: Commit "feat: navigation rail for wide and short screens".

### Task 2: Two-pane quiz in landscape
**Files:** Modify `src/ui/Quiz.tsx`, `src/styles.css`; Test `tests/ui/layout.test.tsx`
**Interfaces:** Quiz markup: `<div class="quiz-panes has-media|no-media"><div class="quiz-media">case + images</div><div class="quiz-body">meta, stem, options, feedback, controls</div></div>` — same elements as today, regrouped.

- [ ] Step 1: Failing tests: an image question renders `.quiz-media` containing the image figure and `.quiz-body` containing the stem; after answering, re-render the app with the wide matchMedia mock flipped (simulated rotation) → the same stem is shown and the chosen option still has `aria-pressed="true"`.
- [ ] Step 2: Run → FAIL.
- [ ] Step 3: Regroup markup; CSS under landscape-quiz query: `.quiz-panes.has-media` grid `minmax(0,1fr) minmax(0,1fr)`, both panes `max-height: calc(100dvh - <bars>)` with own scroll, image `max-height: 100%`; `.no-media` single column max 760px.
- [ ] Step 4: Full suite → PASS. Step 5: Commit "feat: side-by-side image questions in landscape".

### Task 3: Wide layouts for Study, Progress, Settings, picker
**Files:** Modify `src/ui/Home.tsx`, `src/ui/Progress.tsx`, `src/ui/Settings.tsx`, `src/ui/OscePicker.tsx`, `src/styles.css`
- [ ] Step 1: Add wrappers: Study `.home-main` (greeting, quote, hero, resume, shortcuts, hint) and `.home-side` (week strip); Progress `.prog-top` with `.prog-stats` (controls, tiles, chart) and `.prog-side` (weak spots, OSCE), coverage after; Settings `.settings-grid` around cards; OSCE picker list gets `.stations.grid`.
- [ ] Step 2: CSS (wide only): two-column grids; Settings `columns: 2`-style grid; stations 2 columns; New session/Welcome/station centered max 760px.
- [ ] Step 3: Full suite → PASS (existing UI tests cover content). Step 4: Commit "feat: two-column layouts on wide screens".

### Task 4: Bank master–detail
**Files:** Modify `src/ui/Bank.tsx`, `src/styles.css`; Test `tests/ui/layout.test.tsx`
**Interfaces:** Consumes `useWide()`. In wide mode Bank renders `.bank-split` = list pane + `QuestionView` pane (placeholder "Pick a question to see it here" when none); narrow mode unchanged.
- [ ] Step 1: Failing tests: wide mock → opening a question shows both the search box and the explanation; flip mock to narrow → explanation still shown, list hidden, Back returns to the list.
- [ ] Step 2: Run → FAIL. Step 3: Implement. Step 4: Full suite → PASS. Step 5: Commit "feat: Bank list and question side by side on wide screens".

### Task 5: Phone-landscape compaction, screenshots, review, finish
**Files:** Modify `src/styles.css`, `scripts/screens.py` (sizes)
- [ ] Step 1: Short-height tweaks: smaller headings and hero padding, shortcuts row stays 3-up, images capped to viewport height.
- [ ] Step 2: Screenshots at 390×844, 844×390, 820×1180, 1180×820, 360×640 (`SIZES=… python3 scripts/screens.py`); inspect every screen for overlap, clipping, horizontal scroll (also assert `document.documentElement.scrollWidth <= innerWidth` per screen).
- [ ] Step 3: `python3 scripts/contrast.py …` → FAILURES 0; `npm run build` OK; full suite PASS.
- [ ] Step 4: Final whole-branch review; fix Critical/Important test-first; then finishing-a-development-branch.
