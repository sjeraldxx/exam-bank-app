# UI Redesign and Personal Touches Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make Exam Bank look professional and simple to navigate, and make it feel personal (name greeting, time-of-day quotes, cheers at real milestones), without changing study logic, sync or data formats.

**Architecture:** Restyle in place. `src/styles.css` becomes token-based (light + dark). A new pure-logic module `src/personal/` (greeting, quotes, cheers, streak) feeds the screens. A synced `profile` event carries the name. Screens are recomposed: Study hero + Continue, icon tab bar with a new Bank tab (Import + Browse), one-screen New session, condensed Progress, grouped Settings, first-run Welcome.

**Tech Stack:** Preact 11, Vite, TypeScript, Vitest + @testing-library/preact + fake-indexeddb, Playwright (screenshots only).

**Spec:** `docs/superpowers/specs/2026-12-12-ui-redesign-design.md`

## Global Constraints

- No change to quiz logic, FSRS scheduling, sync, CSV formats, OSCE scoring, or stored data shapes (only additions: `profile` event, `defaultSessionSize` setting).
- No new runtime dependencies; icons are inline SVG.
- One sans-serif stack everywhere: `system-ui, -apple-system, "Segoe UI", Roboto, sans-serif` (question stems included).
- Text contrast ≥ 4.5:1 in light and dark; tap targets ≥ 44 px; visible focus; all motion disabled under `prefers-reduced-motion: reduce`; motion ≤ 200 ms.
- Phone 390 px first; ≥ 768 px gets a centered column (max ~640 px).
- Tab bar never covers content; respects `env(safe-area-inset-bottom)`; hidden during an active question (as today).
- Greeting slots: morning 5–11, afternoon 12–17, evening 18–21, late night 22–4 (local hours).
- Cheers: ≥ 85% celebrate, 60–84% steady progress, < 60% encourage; never negative; streak milestones 3, 7, 14, 30, 60, 100; comeback after 2+ days away; at most one cheer toast per session start/end; none mid-question.
- Quotes: original lines plus public-domain historical quotes only (e.g., Osler, Hippocrates, Nightingale); no copyrighted quotes. Mostly English, some Bisaya.
- Continue order: due → weak topics → new/unseen → rest; default 20 (`defaultSessionSize`).
- Streak = consecutive local days with ≥ 1 answered question.

## Review Focus

1. **Name input edge cases:** spaces-only, very long, emoji. Expect: trimmed; empty → treated as no name; > 30 chars cut with "…" in the greeting; emoji kept. (Task 3 test.)
2. **Slot boundaries at night:** 04:59 is late night, 05:00 morning, 21:59 evening, 22:00 late night; quote stays stable across opens within a slot, changes across slots/days. (Task 2 test.)
3. **Continue with thin data:** nothing due, no weak topics, bank smaller than 20 → still starts with what exists; case sets never split; empty bank → existing empty state, no crash. (Task 4 test.)
4. **Two devices set different names:** latest `at` wins on both; an older app build ignores `profile` events. (Task 3 test.)
5. **Dark mode legibility:** amber "Unchecked" chip, image credit line, wrong/correct option states and chart bars stay ≥ 4.5:1. (Task 11 screenshot check with contrast script.)

---

### Task 1: Design tokens, base styles and icons

**Files:**
- Modify: `src/styles.css` (rewrite around tokens)
- Create: `src/ui/Icon.tsx`
- Test: `tests/ui/icon.test.tsx`

**Interfaces:**
- Produces: `Icon({ name, size?, label? }: { name: IconName; size?: number; label?: string })`; `type IconName = 'study' | 'progress' | 'bank' | 'settings' | 'sync' | 'check' | 'flame' | 'back' | 'chevron' | 'chevronDown' | 'target' | 'osce' | 'sliders' | 'search' | 'flag' | 'plus' | 'sparkle' | 'moon' | 'close' | 'image'`. Decorative by default (`aria-hidden="true"`); with `label` it gets `role="img"` + `aria-label`.
- Produces CSS tokens on `:root` (and dark overrides under `@media (prefers-color-scheme: dark)`): `--bg --surface --surface-2 --border --text --text-2 --text-3 --brand --brand-ink --brand-soft --ok --ok-soft --bad --bad-soft --warn --warn-soft --radius --radius-sm --shadow --space-1..6 --font`. Utility classes later tasks use: `.card`, `.btn`, `.btn.primary`, `.btn.ghost`, `.btn.block`, `.seg` (segmented control), `.chip`, `.stat`, `.toast`, `.sheet`, `.muted`, `.sticky-cta`.

- [ ] **Step 1: Write failing test** `tests/ui/icon.test.tsx`: renders `<Icon name="study" />` → an `svg` with `aria-hidden="true"`; `<Icon name="check" label="Done" />` → `getByRole('img', { name: 'Done' })`; every `IconName` renders a non-empty path (loop over exported `ICON_NAMES`).
- [ ] **Step 2: Run** `npx vitest run tests/ui/icon.test.tsx` → FAIL (module missing).
- [ ] **Step 3: Implement** `src/ui/Icon.tsx` with 24×24 stroke icons (`stroke="currentColor"`, width 1.75, round caps), exported `ICON_NAMES`. Rewrite `src/styles.css` on the tokens: deep green brand kept (current `#1f6f5c`-ish), warm-gray neutrals, 16 px card radius, sans-serif stack for everything (remove serif rules), focus ring `2px solid var(--brand)` offset 2px, reduced-motion block. Keep every class name existing screens use until their task replaces it.
- [ ] **Step 4: Run** `npx vitest run` → all pass; `npm run build` → succeeds.
- [ ] **Step 5: Commit** `git commit -am "style: design tokens, dark mode, inline icons"` (add new files first).

### Task 2: Personal logic — greeting, quotes, cheers, streak

**Files:**
- Create: `src/personal/greeting.ts`, `src/personal/quotes.ts`, `src/personal/cheers.ts`, `src/personal/streak.ts`
- Test: `tests/personal/greeting.test.ts`, `tests/personal/cheers.test.ts`, `tests/personal/streak.test.ts`

**Interfaces:**
- Produces:
  - `type Slot = 'morning' | 'afternoon' | 'evening' | 'late'`; `slotOf(d: Date): Slot`
  - `greeting(name: string | undefined, d: Date): string` — e.g. "Good morning, Ana" / sometimes Bisaya ("Maayong buntag, Ana!"); choice stable for date+slot (seeded, not `Math.random`).
  - `displayName(raw: string | undefined): string | undefined` — trim; empty → undefined; > 30 chars → first 29 + "…".
  - `interface Quote { text: string; author?: string; tags: ('general' | 'morning' | 'afternoon' | 'evening' | 'late' | 'comeback')[] }`; `QUOTES: Quote[]` (≥ 80 entries).
  - `pickQuote(d: Date, offset = 0): Quote` — seeded by local date + slot (+ offset for "tap for another"); late slot draws only from `late`-tagged; others from `general` + own slot tag.
  - `type Cheer = { title: string; body: string; tone: 'celebrate' | 'steady' | 'encourage' | 'milestone' | 'welcome' }`
  - `sessionCheer(correct: number, total: number, name?: string, seed?: number): Cheer` (bands 85 / 60)
  - `startCheer(ctx: { name?: string; today: string; lastActiveDay?: string; streak: number; firstToday: boolean }): Cheer | null` — comeback if lastActiveDay ≥ 2 days before today; milestone if streak ∈ {3,7,14,30,60,100} and firstToday; first-session-of-day greeting otherwise when firstToday; else null.
  - `goalCheer(name?: string): Cheer`; `personalBest(events: Event[], today: string): Cheer | null` (most answered in a day; best weekly accuracy with ≥ 20 answers).
  - `streak(events: Event[], today: string): number`; `lastActiveDay(events: Event[], before: string): string | undefined`.

- [ ] **Step 1: Write failing tests.**
  - greeting: `slotOf(new Date(2026,11,12,4,59))==='late'`, `5:00→'morning'`, `11:59→'morning'`, `12:00→'afternoon'`, `17:59→'afternoon'`, `18:00→'evening'`, `21:59→'evening'`, `22:00→'late'`; `greeting('Ana', 9am)` contains "Ana" and matches `/morning|buntag/i`; `greeting(undefined, …)` has no ", ," or trailing comma; `displayName('   ')===undefined`; 40-char name → length 30 ending "…"; `displayName('Rey 🩺')==='Rey 🩺'`.
  - quotes: `QUOTES.length >= 80`; every quote text ≤ 160 chars; `pickQuote(9:00)` equals `pickQuote(10:30)` same day; differs for some pair across 4 slots of a day (assert set size ≥ 2); `pickQuote(23:00).tags` includes `'late'`; `pickQuote(d,1) !== pickQuote(d,0)`.
  - cheers: `sessionCheer(18,20).tone==='celebrate'`, `(14,20)→'steady'`, `(10,20)→'encourage'`, `(0,0)` doesn't throw and isn't negative; no cheer text matches `/fail|bad|lazy|disappoint/i` (loop over seeds 0..20 and all bands); `startCheer({today:'2026-12-12', lastActiveDay:'2026-12-09', streak:1, firstToday:true}).tone==='welcome'`; streak 7 firstToday → `'milestone'`; firstToday false, streak 7 → `null`.
  - streak: attempts on 12-10, 12-11, 12-12 → 3; gap on 12-11 → 1; none today but yesterday → counts up to yesterday (streak alive until day ends); `lastActiveDay` returns latest attempt date before `today`.
- [ ] **Step 2: Run** `npx vitest run tests/personal` → FAIL.
- [ ] **Step 3: Implement** the four files. Seeded pick: hash `${localDate}|${slot}|${offset}` (FNV-1a) mod list length. Write the ≥ 80 quotes: ~55 original (med school, PLE, ward life, consistency, rest; ~12 in Bisaya, e.g. "Hinay-hinay lang, pero padayon."), ~10 `late`-tagged rest lines, ~15 public-domain quotes with author (Osler, Hippocrates, Nightingale, Seneca, Aristotle, Marcus Aurelius). Cheers have 3+ variants per tone, name inserted when present.
- [ ] **Step 4: Run** `npx vitest run tests/personal` → PASS.
- [ ] **Step 5: Commit** `git add src/personal tests/personal && git commit -m "feat: greeting, quotes, cheers, streak"`

### Task 3: Name — profile event, Welcome, Settings "You"

**Files:**
- Modify: `src/domain/types.ts` (add `ProfileEvent` to `Event`), `src/ui/state.ts` (`Data.name`), `src/ui/Settings.tsx` (grouped sections), `src/app.tsx` (welcome gate)
- Create: `src/ui/Welcome.tsx`, `src/personal/profile.ts`
- Test: `tests/personal/profile.test.ts`, `tests/ui/welcome.test.tsx`

**Interfaces:**
- Consumes: `displayName` (Task 2).
- Produces: `type ProfileEvent = { kind: 'profile'; id: string; at: string; device: string; name: string }`; `currentName(events: Event[]): string | undefined` (latest `at`, then `displayName`); `Data.name?: string`; local setting `welcomed?: boolean` in `Settings` (`src/store/db.ts`), set after Welcome is saved or skipped. Welcome shows only when `!settings.welcomed && !Data.name` (a name synced from the other device skips it).

- [ ] **Step 1: Write failing tests.** profile: two events from 'iphone' (at 10:00, "Ana") and 'ipad' (at 11:00, "Rey") → `'Rey'`; latest `'   '` → `undefined`; no profile events → `undefined`; `fromJsonl` of a line with kind `profile` keeps it. welcome (`renderApp({ settings: { welcomed: false } })`): shows "What should I call you?"; typing "Ana" + Continue records a `profile` event (check `store.getEvents()`), then Study shows `/Ana/`; "Skip" goes to Study with no profile event and Welcome not shown again after re-render. Existing UI tests pass `welcomed: true` by default in `tests/helpers/ui.tsx`.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement.** Welcome: one name field (maxLength 40, autocomplete "given-name"), Continue (primary), Skip (ghost); if no token afterwards, show the existing "connect GitHub" hint on Study (not a second screen). Settings regrouped into cards: **You** (name field → records `profile` event on save if changed), **Sync** (token, owner, repo, Sync now, last sync/error), **Study** (exam seconds, default session size 5–100, default 20), **About** (version, bank counts). Same save behavior as today.
- [ ] **Step 4: Run** `npx vitest run` → PASS.
- [ ] **Step 5: Commit** `git commit -m "feat: name via synced profile event, welcome screen, grouped settings"`

### Task 4: Continue studying — question composition

**Files:**
- Modify: `src/session/select.ts`, `src/store/db.ts` (`defaultSessionSize?: number`, default 20)
- Test: `tests/session/select.test.ts` (add cases)

**Interfaces:**
- Produces: `continueQuestions(bank: Question[], count: number, ctx: SelectCtx): Question[]` — concatenates `selectQuestions(bank,{kind:'due'},…)`, then weak-topic units not already picked, then `selectQuestions(bank,{kind:'random'},…)` excluding picked, until `count`; never splits a case set; skips missing-media units (inherits `selectQuestions` rules).

- [ ] **Step 1: Write failing tests:** with 3 due + weak topic having 4 + 30 others and count 20 → first 3 ids are the due ones, next 4 are the weak-topic ones, total 20, no duplicates; no due/no weak, bank of 12 → returns 12; a case set of 4 straddling the cut → included whole (length may be 22); empty bank → `[]`.
- [ ] **Step 2: Run** `npx vitest run tests/session/select.test.ts` → FAIL.
- [ ] **Step 3: Implement** `continueQuestions` (dedupe by id; reuse `selectQuestions` with `count` = remaining).
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `git commit -m "feat: continueQuestions (due → weak → new)"`

### Task 5: App shell — icon tabs, Bank route, header

**Files:**
- Modify: `src/app.tsx`, `src/ui/state.ts` (`Route` adds `'bank'`, keeps `'import'` as an alias that renders Bank → Add), `src/styles.css`
- Test: `tests/ui/screens.test.tsx` (update tab assertions)

**Interfaces:**
- Consumes: `Icon` (Task 1).
- Produces: tabs `Study (study) · Progress (progress) · Bank (bank) · Settings (settings)`; route `'bank'`; `go('import')` lands on Bank with the Add panel open. Header: compact app bar shows the page title for non-Study tabs and the sync status pill (`Icon sync` + "Synced"/"Not synced — tap to fix"/"Offline"); Study has no title bar (greeting is the header).

- [ ] **Step 1: Update/write failing tests:** tab bar has buttons named Study/Progress/Bank/Settings each containing an `svg`; clicking Bank shows "Add questions"; tab bar absent while a question is on screen (existing behavior); sync hint still navigates to Settings.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement**; main gets `padding-bottom: calc(72px + env(safe-area-inset-bottom))`; centered column ≥ 768 px.
- [ ] **Step 4: Run** `npx vitest run` → PASS.
- [ ] **Step 5: Commit** `git commit -m "feat: icon tab bar, Bank tab, app bar"`

### Task 6: Study screen

**Files:**
- Modify: `src/ui/Home.tsx` (recompose), `src/styles.css`
- Create: `src/ui/Toast.tsx`, `src/ui/ProgressRing.tsx`
- Test: `tests/ui/study.test.tsx` (update), `tests/ui/home-personal.test.tsx`

**Interfaces:**
- Consumes: `greeting`, `pickQuote`, `startCheer`, `goalCheer`, `streak`, `lastActiveDay` (Task 2); `Data.name` (Task 3); `continueQuestions`, `defaultSessionSize` (Task 4); `startSession` (existing engine) with `cfg = { questions, mode: 'tutor', fixed: false, secondsPerItem: settings.examSeconds, device, dueIds: new Set(due) }`.
- Produces: `Toast({ cheer, onClose })` (auto-hide 4 s, `role="status"`); `ProgressRing({ value, max, label })` (`role="progressbar"`, aria values).

Layout (spec §6.2): greeting + sync pill → quote (tap = `offset+1`) → hero card (check-in if not done today; else ring/Light-day count, status line "N due · M weak topics", **Continue studying** or **Resume set (x/y)** / **Resume session** when `session` exists) → OSCE in-progress resume card if any → shortcuts row (Weak spots → setup preset weak; OSCE → `go('osce')`; Custom session → `go('setup')`) with calm hints when empty → week strip (7 bars, accuracy, streak with flame) tapping to Progress. Start cheer toast once per app open per day (remember last shown date in `sessionStorage`); goal cheer + brief ring pulse once per day when goal flips to kept.

- [ ] **Step 1: Write failing tests:** with profile "Ana" and now 9:00 → heading matches `/Good morning, Ana|Maayong buntag, Ana/`; a quote is shown and tapping it changes the text; "Continue studying" starts a quiz showing "Question 1 of"; with a paused session the button reads "Resume session"; Weak spots shortcut with no weak topics shows "No weak topics yet" and stays enabled-looking (not `disabled`), tapping explains nothing to practice; streak of 3 shows "3-day streak"; check-in still records a `checkin` event.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npx vitest run` → PASS.
- [ ] **Step 5: Commit** `git commit -m "feat: personal Study screen with Continue, quote, cheers"`

### Task 7: New session (Custom) screen

**Files:**
- Modify: `src/ui/Setup.tsx`, `src/styles.css`
- Test: `tests/ui/study.test.tsx` (setup cases)

**Interfaces:**
- Consumes: existing `selectQuestions`, `Scope`, `setupPreset`; `defaultSessionSize`.
- Produces: same session start behavior; UI = segmented "What" (Due · Weak · Random · Topics · Unchecked), stepper (−/+ by 5, 5–100, initial `defaultSessionSize`), Fixed set switch, Mode segmented (Tutor · Exam), topic picker as subject-grouped collapsible list; sticky bottom CTA "Start N questions" (N = actually selectable count; disabled with reason when 0); Back in app bar.

- [ ] **Step 1: Update tests:** CTA text "Start 20 questions" visible without scrolling (it's inside `.sticky-cta`); choosing Due with nothing due shows "Nothing due right now" and disables CTA; paused-session notice still appears.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** `npx vitest run` → PASS.
- [ ] **Step 5: Commit** `git commit -m "feat: one-screen New session with sticky start"`

### Task 8: Quiz, review and session summary

**Files:**
- Modify: `src/ui/Quiz.tsx`, `src/ui/Review.tsx`, `src/ui/MediaImage.tsx` (styling only), `src/styles.css`
- Test: `tests/ui/study.test.tsx`, `tests/ui/clinical.test.tsx` (update text)

**Interfaces:**
- Consumes: `sessionCheer`, `personalBest` (Task 2), `Data.name`, `Icon`.
- Produces: option states with icon + color (`check` for correct, `close` for wrong chosen); confidence as `.seg`; progress bar slimmer in an app bar with "End"; end-of-session summary card at top of Review: score ring, "x/y correct · mm:ss", cheer title/body, buttons "Review answers" (existing list below) and "Back to Study".

- [ ] **Step 1: Write failing tests:** finishing a 2-question session with both right shows a summary with "2/2" and a cheer of tone celebrate (assert title text is one of the celebrate variants via exported `CHEER_VARIANTS.celebrate`); a wrong answer shows an element with accessible name "Wrong" next to the chosen option and "Correct" next to the answer.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement** (no logic change to engine). **Step 4: Run** `npx vitest run` → PASS.
- [ ] **Step 5: Commit** `git commit -m "feat: polished quiz states and session summary with cheer"`

### Task 9: Progress screen

**Files:**
- Modify: `src/ui/Progress.tsx`, `src/styles.css`
- Test: `tests/ui/screens.test.tsx` (progress cases)

**Interfaces:**
- Consumes: `summarize`, `topicStatuses`/`Data.statuses`, `osceSummary`, `streak`.
- Produces: period seg + range nav; 4 tiles (Answered, Accuracy, Goals kept, Streak); daily bar chart with goal line (inline SVG, labeled axis, bars use `--brand`, missed-goal days `--bad`); Weak spots top 5 with "Practice" (preset `filter` topics:[t]); OSCE ward rows (score bar); Coverage: one row per PLE subject — name, stacked mastery bar, "m mastered · p in progress · w weak · n new", chevron; expanded lists topics with status dot and `answered/total`. All subjects collapsed by default; "By course" toggle kept.

- [ ] **Step 1: Write failing tests:** Coverage shows subject rows with `aria-expanded="false"`; topic names not in the DOM until expanded; expanding "Anatomy & Histology" (fixture subject) reveals its topics; Practice on a weak spot opens New session with that topic chosen.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** `npx vitest run` → PASS.
- [ ] **Step 5: Commit** `git commit -m "feat: condensed Progress with collapsible coverage"`

### Task 10: Bank tab — overview, Add, Browse

**Files:**
- Create: `src/ui/Bank.tsx`, `src/ui/QuestionView.tsx`
- Modify: `src/ui/Import.tsx` (render as a panel inside Bank; logic unchanged), `src/app.tsx`
- Test: `tests/ui/bank.test.tsx`

**Interfaces:**
- Consumes: `Data.bank`, `Data.stations`, `Data.media`, `settings.lastSync`; existing verify/flag event shapes (`VerifyEvent`, `FlagEvent`); `MediaImage`.
- Produces: Bank = stats card (questions, image questions, case sets, OSCE stations, last sync) → "Add questions" (opens Import panel) → Browse: search box (stem/topic, case-insensitive), subject filter chips, list (topic, first 90 chars of stem, badges Image/Case/Unchecked), tap → `QuestionView` (stem, image, options with answer marked, explanation, "Mark as checked"/"Mark unchecked", "Flag a problem" with note) → Back.

- [ ] **Step 1: Write failing tests:** Bank shows question count matching fixture; searching a fixture stem word filters the list to matching items; opening a question shows its explanation; "Mark as checked" records a `verify` event with `verified: true`; `go('import')` (via empty-bank "Add questions") shows the Add panel.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement** (list renders max 50 rows with "Show more"). **Step 4: Run** `npx vitest run` → PASS.
- [ ] **Step 5: Commit** `git commit -m "feat: Bank tab with browse, verify and flag"`

### Task 11: Polish pass — OSCE screens, visual check, contrast

**Files:**
- Modify: `src/ui/OscePicker.tsx`, `src/ui/OsceStation.tsx` (class names/markup only), `src/styles.css`
- Create: `scripts/screens.py` (Playwright screenshots with the fake GitHub API backed by a local data folder; not shipped)
- Test: existing `tests/ui/osce.test.tsx` passes unchanged

- [ ] **Step 1:** Restyle OSCE picker (ward groups as cards, redo badge) and station (timer in app bar, chat bubbles for patient/you) using tokens; run `npx vitest run` → PASS.
- [ ] **Step 2:** `python3 scripts/screens.py` at 390×844 and 820×1180, light and dark (`color_scheme`), for Welcome, Study, New session, Quiz answered (wrong), Summary, Progress (one subject expanded), Bank, Question view, Settings, OSCE station. Inspect each; fix overflow, clipping, tab-bar overlap.
- [ ] **Step 3:** Contrast check: script samples computed colors of `.chip.unchecked`, `.credit`, option correct/wrong text, `.muted`, chart labels in both themes and asserts ratio ≥ 4.5; fix tokens until it passes.
- [ ] **Step 4: Commit** `git commit -m "style: OSCE polish, visual and contrast fixes"`

### Task 12: Review, deploy, hand-off

- [ ] **Step 1:** Whole-branch review by a fresh reviewer against the spec and Global Constraints; fix Critical/Important with RED→GREEN tests.
- [ ] **Step 2:** `npm run build` and `npx vitest run` → all pass; push `main`; confirm the Pages deploy finishes (`gh run list --limit 1` or Actions page) and the live URL loads.
- [ ] **Step 3:** Send the owner the light/dark phone screenshots from Task 11 and a note: open the app once online; the Welcome screen asks for your name once; the other device picks it up after it syncs.
