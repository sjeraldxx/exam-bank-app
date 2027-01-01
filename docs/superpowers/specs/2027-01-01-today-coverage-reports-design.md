# Today list, exam coverage, reports and notes link — design

Approved by the student on 2027-01-01.

## Why

The app has many tools but only ~45 answered questions in its history. Studying should start with one tap and
be aimed at the exam that is actually next (the school's comprehensive exam now; later courses and the PLE).
Reports the student sends about questions go nowhere today, and "checked" does not say against what.

## Goals

- One Today card that turns "I have N minutes" into a short checklist that ticks itself off.
- Each exam date can carry its coverage (subjects, bank topics, or a pasted syllabus matched to topics); new
  questions, readiness and a session option follow the next exam's coverage.
- Reports show Open or Fixed; the fixer (Claude) marks fixes in the data repo.
- From a question, find the matching pages in the student's own notes and record "checked against" a page.

Non-goals: a mixed in-one-screen session; automatic fixing; editing questions in the app.
Anti-goals: anything that makes the Study screen busier than it is; breaking exams with no coverage set.

## Approaches

- Today list: (A) checklist of blocks, each opening an existing screen — chosen, reuses known screens, low risk;
  (B) one long mixed session — rejected, a new session type across question kinds.
- Coverage entry: subject chips, topic chips, and a pasted syllabus matched to topics for confirmation — all
  three, since they write the same coverage shape.
- Fix status: (A) a `reports/fixes.json` file in the data repo keyed by flag id — chosen, one file Claude edits;
  (B) a new event kind written from outside the app — rejected, history is the app's own log.

## Decisions

- Time choices 20 / 45 / 90 minutes. Estimates: 1 min per question, 0.5 min per recall card, lesson minutes.
- Order: due reviews, due course recall, new questions (next exam's coverage, today's target; 10 if no exam),
  next lesson if it fits. A line is done when today's count since the list was made reaches its target.
- The list and its starting counts live on the device for the day (localStorage); nothing new is synced.
- `ExamDate.coverage?: { subjects: SubjectCode[]; topics: string[] }`; empty or missing = whole bank.
- Syllabus matching: each pasted line is matched to bank topics by shared meaningful words; the student confirms.
- Fixes: `reports/fixes.json` = `{ "<flagId>": { "note": "...", "at": "YYYY-MM-DD" } }`, pulled at sync.
- Notes search query: the question's topic plus the correct option's text.
- `VerifyEvent.source?: { path: string; page: number }` when checked from a notes hit.

## Left to the builder

Layout and wording inside the existing card styles; exact matching thresholds, tested.
