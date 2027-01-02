# Prescribe Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A prescribing trainer of stepped patient cases with drug cards, synced from `rx/` in the data repo and scheduled like course recall.

**Architecture:**
- Rx cases and drug cards are JSON files in `rx/cases/` and `rx/drugs/`.
- They are parsed by `src/rx/parse.ts` and stored in the existing `course` object store as a new kind of `CourseFile`.
- Grading lives in `src/rx/grade.ts`; results are recorded as `recall` events with item key `rx/<caseId>`.
- The UI is `src/ui/Prescribe.tsx`, on routes `prescribe` and `rxcase`.

**Tech Stack:** Preact, TypeScript, idb, ts-fsrs, vitest and testing-library.

**Spec:** docs/superpowers/specs/2027-01-02-prescribe-design.md

## Global Constraints
- No new IndexedDB version; reuse the `course` store (key = repo path).
- The data validator (`tests/data`) must check every `rx/` file.
- A pick can change until the learner taps Check.
- A dose is right when the number is inside [min, max] in the accepted unit, the frequency is in the accepted list, and the duration in days is inside its range. A duration of null means the case has no duration (a single dose or long-term).
- Case grades: 0 misses is `good`, 1 is `hard`, 2 or more is `again`.

## Review Focus
- A comma or space in a number ("1,000", " 500 ") is read as a number.
- A drug id in a case with no drug card is rejected by the parser check, so the case never shows a dead link.
- Twists render after the earlier step's feedback, never before.
- A stale rx file removed from the repo is removed on sync.
- A case with no steps, or a choose step whose answer is not among its options, is rejected.

---

### Task 1: Rx types, parser and cross-check
**Files:**
- Create: `src/rx/types.ts`, `src/rx/parse.ts`
- Test: `tests/rx/parse.test.ts`

**Produces:**
- `RxCase`, `RxStep` (`choose` | `dose`), `DrugCard`
- `parseRxCase(text, path): {rxCase?, errors}`
- `parseDrug(text, path): {drug?, errors}`
- `checkRxCase(c, drugIds: Set<string>): string[]`

Tests cover: a valid case parses; a choose answer not in the options is rejected; a dose step with min > max is rejected; an unknown drug id is reported by checkRxCase; a valid drug card parses; a drug card missing its mechanism is rejected.

### Task 2: Grading
**Files:**
- Create: `src/rx/grade.ts`
- Test: `tests/rx/grade.test.ts`

**Produces:**
- `FREQUENCIES` (fixed labels)
- `parseAmount(s): number | null`
- `gradeChoose(step, picked: string[]): boolean`
- `gradeDose(step, {amount, unit, frequency, days}): {ok, parts: {dose, frequency, duration}}`
- `caseRating(misses: number): 'good' | 'hard' | 'again'`
- `rxSchedule` / `dueRx(schedule, now, cases)`: cases due, oldest first

### Task 3: Store, sync and validator
**Files:**
- Modify: `src/store/db.ts` (CourseFile gains `{rxCase}` | `{drug}`; getCourse returns rxCases and drugs)
- Modify: `src/sync/sync.ts` (pull `rx/drugs/` first, then `rx/cases/`, checked against the drug ids; remove stale files)
- Modify: `tests/data/validate-data.test.ts`
- Test: `tests/sync/sync.test.ts` (an rx case and a drug sync, and a case with an unknown drug is skipped)

### Task 4: Prescribe UI
**Files:**
- Create: `src/ui/Prescribe.tsx`
- Modify: `src/ui/state.ts` (data.rx, routes, rxNav), `src/app.tsx`, `src/ui/Home.tsx` (Prescribe card), `src/styles.css`
- Test: `tests/ui/prescribe.test.tsx`

Tests cover:
- Study shows a "Prescribe" card.
- The screen lists conditions, and Start opens the due or next case.
- A choose step can change its pick before Check, then shows why and why not.
- The dose form marks a wrong duration.
- A twist appears only after the earlier step is checked.
- Finishing records a recall event with itemId `rx/<id>` and the right rating.
- A drug chip opens its card, with a boxed warning if it has one.
- The drug list search filters by name.
- Report a problem records a flag with qid `rx/<id>`.

### Task 5: Content batch 1 (data repo)
Drug cards and about 15 cases across the first conditions. Validate with the data test, then run a fact-check subagent and fix its findings.
