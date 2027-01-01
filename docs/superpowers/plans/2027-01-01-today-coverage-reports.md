# Today list, exam coverage, reports and notes link Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A one-tap Today checklist, per-exam coverage that steers new questions and readiness, visible report status, and a link from questions to the student's own notes.

**Architecture:** Pure functions in `src/today/`, `src/stats/coverage.ts` and `src/review/reports.ts`, each unit-tested, then thin UI in the existing Home, Plan, Setup, Progress, Bank and QuestionView/Quiz screens. Coverage rides on the existing `plan` event; fixes come from a new synced data file.

**Tech Stack:** Preact + TypeScript + Vite, Vitest + Testing Library, IndexedDB store, GitHub data repo sync.

**Spec:** docs/superpowers/specs/2027-01-01-today-coverage-reports-design.md

## Global Constraints

- Time choices exactly 20, 45, 90 minutes; 1 min per question, 0.5 min per recall card, lesson `minutes`.
- 10 new questions when no exam date is set.
- An exam with no coverage behaves exactly as before.
- Fixes file path `reports/fixes.json`, shape `{ [flagId]: { note: string; at: string } }`.
- No new synced event kinds; `plan` and `verify` events gain optional fields only.
- Full suite, `npx tsc --noEmit -p .` and `DATA_DIR=../exam-bank-data npx vitest run tests/data` green before merge.

## Review Focus

- A Today list made yesterday must not show today; a new day starts with the minute chooser.
- Counts already made before the list was built must not tick lines off (baseline, not totals).
- Coverage with topics that no longer exist in the bank must not empty the plan silently (falls back to whole bank when nothing matches).
- A pasted syllabus with blank lines, bullets and numbering must still match.
- A malformed or missing `reports/fixes.json` must not break sync; reports stay "Open".

---

### Task 1: Today list logic

**Files:** Create `src/today/build.ts`; Test `tests/today/build.test.ts`

**Interfaces — Produces:**
- `type TodayKind = 'reviews' | 'recall' | 'new' | 'lesson'`
- `interface TodayLine { kind: TodayKind; target: number; minutes: number; lessonId?: string; title?: string }`
- `buildToday(input: { minutes: 20 | 45 | 90; due: number; recallDue: number; newLeft: number; lesson?: { id: string; title: string; minutes: number } }): TodayLine[]`
- `interface TodayCounts { reviews: number; recall: number; new: number; lessonsDone: string[] }`
- `todayCounts(events: Event[], today: string): TodayCounts` (attempts today with `wasDue`; `recall` events today; first-ever attempts today; `lessondone` ids today)
- `lineDone(line: TodayLine, base: TodayCounts, now: TodayCounts): boolean`

- [ ] Tests: 20 min with due 30 → one reviews line target 20; 45 min due 10, recall 8, newLeft 40 → reviews 10, recall 8, new 31; 90 min with a 12-min lesson and little else → lesson included; lesson excluded when it does not fit; zero-count lines omitted; `lineDone` uses base (base reviews 5, now 14, target 10 → false; now 15 → true); lesson line done when its id is in now.lessonsDone.
- [ ] Run, watch fail; implement; run green; commit.

### Task 2: Today card on Home

**Files:** Create `src/ui/Today.tsx`; Modify `src/ui/Home.tsx`; Test `tests/ui/today.test.tsx`

**Interfaces — Consumes:** Task 1; `selectQuestions`, `pickNew`, `dayPlan`, `startSession`, `nextLesson`, `lessonProgress`.
Stored per device: localStorage `today-v1` = `{ date, minutes, lines, base }`.

- [ ] Tests: with nothing chosen the card offers 20/45/90; choosing 45 shows lines with counts; tapping the reviews line starts a quiz; after answering the target the line shows done; a stored list from another date is ignored.
- [ ] Implement; new questions use `pickNew` on the coverage-filtered bank (Task 3 hook: `coverageBank`), count `newLeft` from `dayPlan` or 10; recall line goes to `courserecall`; lesson line opens the lesson (`courseNav`).
- [ ] Green, screenshot check, commit.

### Task 3: Coverage logic

**Files:** Create `src/stats/coverage.ts`; Modify `src/domain/types.ts` (`ExamDate.coverage?`), `src/stats/plan.ts`; Test `tests/stats/coverage.test.ts`

**Interfaces — Produces:**
- `interface Coverage { subjects: SubjectCode[]; topics: string[] }`
- `inCoverage(q: Question, c?: Coverage): boolean` (no coverage or both empty → true; subject or topic match → true)
- `coverageBank(bank: Question[], c?: Coverage): Question[]` (falls back to `bank` if the filter leaves nothing)
- `matchSyllabus(text: string, topics: string[]): { line: string; matches: string[] }[]` (strip bullets/numbers, drop blank lines, match by shared words of length ≥4 ignoring case and stop words; exact topic names first)
- `dayPlan` counts unseen/new only within the next exam's coverage.

- [ ] Tests for each, including the Review Focus cases (stale topics fall back; bullets and numbering).
- [ ] Fail, implement, green, commit.

### Task 4: Coverage editor and uses

**Files:** Modify `src/ui/Plan.tsx`, `src/ui/Setup.tsx` (scope `'coverage'`), `src/session/select.ts`, `src/ui/Progress.tsx`, `src/ui/planSession.ts`; Test `tests/ui/coverage.test.tsx`

- [ ] Tests: add subjects and topics to an exam and save → plan event carries coverage; paste two syllabus lines → matches shown ticked, untick one, save; Setup shows "This exam's coverage" and builds only covered questions; Progress shows readiness for the next exam's coverage.
- [ ] Implement, green, commit.

### Task 5: Report status

**Files:** Create `src/review/reports.ts`; Modify `src/sync/sync.ts`, `src/store/db.ts` (key-value put/get for `reports/fixes.json`), `src/ui/Bank.tsx`; Test `tests/review/reports.test.ts`, `tests/ui/reports.test.tsx`, sync test case.

**Interfaces — Produces:** `parseFixes(json: string): Record<string, { note: string; at: string }>` (bad JSON → `{}`); `myReports(events, fixes, bank): { flag: FlagEvent; q?: Question; fix?: {note; at} }[]` newest first.

- [ ] Tests incl. malformed file; Bank "My reports" shows Open and Fixed with the note.
- [ ] Implement, green, commit.

### Task 6: Find in my notes and checked-against

**Files:** Modify `src/domain/types.ts` (`VerifyEvent.source?`), `src/ui/QuestionView.tsx`, `src/ui/Quiz.tsx` feedback; Create `src/ui/NotesLink.tsx`; Test `tests/ui/notes-link.test.tsx`

**Interfaces — Consumes:** `searchNotes`, store notes index and texts, `setOpenNote({ path, sha, page, query })`.

- [ ] Tests: after answering, "Find in my notes" lists matching pages (query = topic + correct option text); tapping opens the note at that page; "Checked against this page" records a verify event with source; no notes → says notes arrive with sync.
- [ ] Implement, green, commit.

### Final

- [ ] Full suite, tsc, data validation; screenshots of Home Today card, Plan coverage, Bank reports; fresh reviewer on the branch; fix Critical/Important; merge; deploy; create an empty `reports/fixes.json` (`{}`) in the data repo.
