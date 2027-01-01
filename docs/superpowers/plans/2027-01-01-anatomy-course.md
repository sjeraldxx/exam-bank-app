# Anatomy Course (Stage 1) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A guided anatomy-for-surgery course: lessons synced from the data repo, a step-by-step lesson player with hide-the-label and build-up diagrams, recall items self-graded on an FSRS schedule, and the first four lessons (abdominal wall and inguinal region, plus hernia surgery memory).

**Architecture:** Lessons are JSON files and diagrams are SVG files under `course/` in the private data repo. Sync pulls them into a new IndexedDB store, the same way OSCE stations are pulled. The app adds pure modules in `src/course/` (parse, sanitize, answer matching, schedule) and UI screens reached from a Study-page card. Progress and grades are new event kinds in the synced history.

**Tech Stack:** Preact + TypeScript + Vite, idb, ts-fsrs, vitest + @testing-library/preact + fake-indexeddb, Playwright for screenshots.

**Spec:** `docs/superpowers/specs/2027-01-01-anatomy-course-design.md`

## Global Constraints

- The content lives only in `exam-bank-data` (private); the app repo holds no lesson text.
- 15 minutes or less per lesson; at most 12 labeled parts per diagram.
- Diagrams are original schematics; every lesson lists `sources` and has `verified: true` before it ships.
- Diagrams use the app's CSS variables (`var(--ink)`, `var(--scrub)`, etc.) so dark mode works. No hard-coded fills, except `none`.
- Touch targets of 44 px or more; every diagram part can be revealed with a button, not only by tapping the drawing.
- SVG from the data repo is sanitized before insertion (no `<script>`, `<foreignObject>`, `on*` attributes, or external `href`).
- Recall FSRS uses the same settings as `src/srs/scheduler.ts` (`enable_fuzz: false`, `enable_short_term: false`), but in its own map.
- Course items never enter question sessions or the question `due` count.
- The DB version goes from 3 to 4 with a `course` store; existing stores are untouched.

## Review Focus

1. **A lesson file with a mistake** (bad JSON, a missing diagram, a part with no SVG match). Sync keeps the device copy, reports the problem in Settings, and never crashes the Course screen.
2. **A typed answer with a typo or alias** ("ilioinguinal n.", "Ilio-inguinal nerve") counts as a match. A different structure with a similar name ("iliohypogastric") does not.
3. **Leaving mid-lesson** and returning resumes at the same step, including on the other device after sync.
4. **Dark mode**: diagram lines and labels stay visible.
5. **No lessons synced yet** (no token, or an old data repo): the Course card explains what to do instead of showing an empty screen.

---

### Task 1: Lesson format and parser

**Files:**
- Create: `src/course/types.ts`, `src/course/parse.ts`
- Test: `tests/course/parse.test.ts`

**Interfaces:**
- Produces:
  - `Lesson { id, unit, order, title, kind: 'anatomy'|'surgery', minutes, goal, leaveOut, steps: Step[], items: RecallItem[], sources: string[], verified: boolean, file: string }`
  - `Step`, a union:
    - `{type:'diagram', diagram, caption}`
    - `{type:'build', diagram, groups: {parts: string[], note: string}[]}`
    - `{type:'table', columns: string[], rows: {cells: string[], test?: number[]}[]}`
    - `{type:'mnemonic', mnemonic, expansion: string[], tip?}`
    - `{type:'surgeon', text}`
    - `{type:'note', text}`
  - `DiagramSpec { id, title, parts: {id, name, aliases: string[]}[] }`, inside `lesson.diagrams`
  - `RecallItem`, a union:
    - `{id, type:'label', diagram, part}`
    - `{id, type:'blank', text /* contains ___ */, answer, aliases}`
    - `{id, type:'order', prompt, sequence: string[]}`
    - `{id, type:'cell', step: number, row: number, col: number}`
  - `parseLesson(text: string, file: string): { lesson: Lesson | null; errors: string[] }`
  - `checkDiagram(spec: DiagramSpec, svg: string): string[]`: returns problems when a part has no `data-part`, a `data-part` isn't listed, there are more than 12 parts, or a build group references an unknown part.

- [ ] **Step 1: Write failing tests** in `tests/course/parse.test.ts`:
  - `parses a valid lesson`: a fixture with every step type. Expect `lesson.steps.length` and `lesson.items.length`.
  - `rejects bad JSON, unknown step types, minutes > 15, an item whose diagram or part is unknown, a cell item pointing at a missing cell`. Each returns `lesson: null` with a message naming the problem.
  - `checkDiagram flags missing and extra parts and more than 12 parts`.
- [ ] **Step 2: Run `npx vitest run tests/course/parse.test.ts`.** Expected: FAIL (module missing).
- [ ] **Step 3: Implement `parse.ts`.** It follows the shape of `src/osce/station.ts`: a `need(cond, msg)` collector, with strings trimmed.
- [ ] **Step 4: Run the tests.** Expected: PASS.
- [ ] **Step 5: Commit** `course: lesson format and parser`.

### Task 2: SVG sanitizing and answer matching

**Files:**
- Create: `src/course/svg.ts`, `src/course/answer.ts`
- Test: `tests/course/svg.test.ts`, `tests/course/answer.test.ts`

**Interfaces:**
- Produces:
  - `sanitizeSvg(svg: string): string`: keeps only an allowlist of elements (`svg g path line polyline polygon rect circle ellipse text tspan title defs marker use`) and attributes (geometry, `fill`, `stroke*`, `transform`, `class`, `data-part`, `data-label`, `data-group`, `viewBox`, `font-*`, `text-anchor`, `marker-*`, and `href` only when it starts with `#`).
  - `normalize(s: string): string`: lowercase, strips punctuation and hyphens, expands `n.`→`nerve`, `a.`→`artery`, `v.`→`vein`, `m.`→`muscle`, `lig.`→`ligament`, and collapses spaces.
  - `matches(typed: string, answer: string, aliases: string[]): boolean`: compares normalized strings. Edit distance up to 1 is allowed when the answer is 6 characters or fewer, up to 2 when longer. No match if the typed text equals a different known part's normalized name (the `others` param).
  - Full signature: `matches(typed, answer, aliases, others: string[] = [])`.
- [ ] **Step 1: Write failing tests.**
  - svg: strips `<script>`, `onclick`, `<foreignObject>`, and `href="http…"`; keeps `data-part`.
  - answer:
    - `matches('ilioinguinal n.', 'Ilioinguinal nerve', [])` is true.
    - `matches('Ilio-inguinal nerve', …)` is true.
    - `matches('iliohypogastric nerve', 'Ilioinguinal nerve', [], ['Iliohypogastric nerve'])` is false.
    - `matches('ASIS', 'Anterior superior iliac spine', ['ASIS'])` is true.
    - `matches('', …)` is false.
- [ ] **Step 2: Run the tests.** Expected: FAIL.
- [ ] **Step 3: Implement.** `sanitizeSvg` uses `DOMParser` (`image/svg+xml`) with a recursive allowlist walk, then `XMLSerializer`.
- [ ] **Step 4: Run the tests.** Expected: PASS.
- [ ] **Step 5: Commit** `course: svg sanitizing and answer matching`.

### Task 3: Progress events and the recall schedule

**Files:**
- Modify: `src/domain/types.ts`
- Create: `src/course/progress.ts`
- Test: `tests/course/progress.test.ts`

**Interfaces:**
- Produces:
  - **Events:**
    - `LessonStepEvent {kind:'lessonstep', lessonId, step}`
    - `LessonDoneEvent {kind:'lessondone', lessonId}`
    - `RecallEvent {kind:'recall', itemId /* "<lessonId>/<itemId>" */, rating: 'again'|'hard'|'good'}`
    - All three are added to the `Event` union.
  - `recallSchedule(events): Map<string, CardState>`: FSRS with Again/Hard/Good ratings, same settings as `scheduler.ts`.
  - `dueRecall(schedule, now, lessons): string[]`: the keys of items due, limited to lessons present and done.
  - `lessonProgress(events): { step: Map<string, number>; done: Set<string> }`
  - `nextLesson(lessons, done): Lesson | null`: the first lesson by (unit order, order) that isn't done.
- [ ] **Step 1: Write failing tests.**
  - A `good` rating moves the due date out by more than 1 day.
  - `again` makes the item due tomorrow.
  - Items of undone lessons are not due.
  - `lessonProgress` returns the latest step.
  - `nextLesson` skips done lessons and orders by unit, then order.
- [ ] **Step 2: Run the tests.** Expected: FAIL.
- [ ] **Step 3: Implement.** Reuse `fsrs`, `createEmptyCard` and `Rating` from ts-fsrs, the way `buildSchedule` does.
- [ ] **Step 4: Run the tests.** Expected: PASS.
- [ ] **Step 5: Commit** `course: progress events and recall schedule`.

### Task 4: Storage and sync

**Files:**
- Modify: `src/store/db.ts` (version 4, `course` store keyed by path; `putCourseFile(path, value|null)`, `getCourse(): {lessons: Lesson[]; svgs: Map<string,string>}`)
- Modify: `src/sync/sync.ts` (pull `course/lessons/*.json` and `course/diagrams/*.svg`; validate with `parseLesson` + `checkDiagram`; report problems with `remember`; drop stale files)
- Modify: `src/ui/state.ts` (add `lessons`, `svgs`, `recall`, `recallDue` to `Data`)
- Test: `tests/store/db.test.ts`, `tests/sync/sync.test.ts` (new cases)

**Interfaces:**
- Consumes: `parseLesson`, `checkDiagram` (Task 1); `recallSchedule`, `dueRecall` (Task 3).
- Produces:
  - `Data.lessons: Lesson[]`
  - `Data.svgs: Map<string, string>`, keyed by diagram id (the file name without `.svg`)
  - `Data.recallDue: string[]`
- [ ] **Step 1: Write failing tests.**
  - db: a version 3 DB upgrades to 4 and keeps its questions. `putCourseFile` then `getCourse` round-trips.
  - sync:
    - The fake repo with `course/lessons/l1.json` and `course/diagrams/d1.svg` puts both on the device.
    - A broken lesson keeps the old copy and adds a problem naming the file.
    - A removed lesson disappears.
- [ ] **Step 2: Run the tests.** Expected: FAIL.
- [ ] **Step 3: Implement.** Lessons are parsed with diagrams already present in the same sync, so diagrams are pulled first.
- [ ] **Step 4: Run the tests.** Expected: PASS, with the full suite green.
- [ ] **Step 5: Commit** `course: store and sync lessons`.

### Task 5: Data repo validation

**Files:**
- Modify: `tests/data/validate-data.test.ts`

- [ ] **Step 1: Add a `course` section.**
  - Every lesson in `course/lessons` parses.
  - Every referenced diagram exists, and `checkDiagram` returns no problems.
  - Lesson ids are unique.
  - Every lesson has `verified: true` and at least one source.
- [ ] **Step 2: Run `DATA_DIR=../exam-bank-data npx vitest run tests/data`.** Expected: PASS (no course folder yet, so the section is skipped).
- [ ] **Step 3: Commit** `data validation: course lessons`.

### Task 6: Course screens

**Files:**
- Create:
  - `src/ui/Course.tsx` (Course list, Lesson player, Recall runner)
  - `src/ui/Diagram.tsx` (renders a sanitized SVG; modes `study | hide | build | highlight`; part buttons)
- Modify:
  - `src/ui/state.ts`: routes `course | lesson | recall`; `openLesson` and `setOpenLesson`
  - `src/app.tsx`: routes; the tab mapping sends these to Study
  - `src/ui/Home.tsx`: the "Anatomy course" shortcut card, with reviews due and the next lesson
  - `src/styles.css`
- Test: `tests/ui/course.test.tsx`

**Interfaces:**
- Consumes: `Data.lessons`, `Data.svgs`, `Data.recallDue`; `matches`, `sanitizeSvg`, `lessonProgress`, `nextLesson`.
- Behavior:
  - **Lesson player:** one step at a time, with Back and Next and progress dots. It records `lessonstep` on each step change and resumes at the recorded step.
  - **Diagram step:**
    - "Study" shows all labels.
    - "Hide labels" hides every `[data-label]`.
    - Part buttons below the diagram reveal one label each and highlight its part.
  - **Build step:** "Next part" reveals `data-group` n+1 and shows its note.
  - **Table step:** cells listed in `test` show as "Tap to reveal" buttons.
  - **Finish:** records `lessondone`, then runs the lesson's items.
  - **Recall runner:**
    - shows the item: label items highlight the part with labels hidden; blanks show the sentence; order items show shuffled chips to tap in order; cell items show the table with that cell blank;
    - an optional text input with a "Check" button shows a match or no match;
    - "Show answer" reveals it;
    - then Forgot / Hard / Got it records `recall`.
  - **Study card:** "Anatomy course · N reviews due" or "Next: <lesson title>". With no lessons: "Lessons arrive when you sync" and a button to Settings.
- [ ] **Step 1: Write failing UI tests** with a seeded course (one lesson with a diagram, a build, a table and 3 items):
  - The Study card shows the next lesson.
  - Opening it, pressing Next through the steps, and leaving then returning resumes at the same step.
  - Hide labels, then the part button, reveals that label.
  - Finishing shows the recall item. Typing an alias shows "Matches". "Got it" records a `recall` event with rating `good`.
  - With no lessons, the card says lessons arrive when you sync.
- [ ] **Step 2: Run `npx vitest run tests/ui/course.test.tsx`.** Expected: FAIL.
- [ ] **Step 3: Implement the screens.**
- [ ] **Step 4: Run the tests.** Expected: PASS. Then `npx tsc --noEmit` is clean and the full suite is green.
- [ ] **Step 5: Commit** `course: lesson player, recall runner and Study card`.

### Task 7: Lessons 1–4 (data repo)

**Files (in `/home/claude/exam-bank-data`):**
- `course/lessons/01-abdominal-wall-layers.json` + `course/diagrams/abdominal-wall-layers.svg`, `course/diagrams/rectus-sheath.svg`
- `course/lessons/02-inguinal-canal.json` + `course/diagrams/inguinal-canal.svg`
- `course/lessons/03-hesselbach-femoral.json` + `course/diagrams/hesselbach-triangle.svg`, `course/diagrams/femoral-sheath.svg`
- `course/lessons/04-surgery-memory-hernias.json` (tables, mnemonics, no diagram required)

- [ ] **Step 1: Check every fact** against at least two references via web search (anatomy: Moore/Snell/TeachMeAnatomy/StatPearls; surgery: Sabiston/Schwartz/StatPearls). Record them in `sources`.
- [ ] **Step 2: Write the lessons**, each 10–15 minutes with 3–8 recall items and a `leaveOut` line. Draw the diagrams as simplified schematics using CSS variables, with 12 parts or fewer.
- [ ] **Step 3: Run `DATA_DIR=../exam-bank-data npx vitest run tests/data`.** Expected: PASS.
- [ ] **Step 4: Render each diagram** in a browser in light and dark mode. Check that labels sit on the right structures.
- [ ] **Step 5: Commit and push** the data repo: `course: lessons 1-4 (abdominal wall, inguinal canal, Hesselbach/femoral, hernia surgery memory)`.

### Task 8: Verify and ship

- [ ] **Step 1: Run the full suite, `tsc` and `npm run build`.** Expected: all green, and the build precaches.
- [ ] **Step 2: Take Playwright screenshots** (phone light and dark, iPad): the Study card, a diagram step with labels hidden, a build step, a table step, and the recall runner. Check for horizontal overflow and console errors.
- [ ] **Step 3: Merge `course` to main and push.** Expected: the Deploy run succeeds.
