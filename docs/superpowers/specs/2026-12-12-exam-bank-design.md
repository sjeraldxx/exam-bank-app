# Exam Bank — Design (Phase 1: PLE Question Bank)

Date: 2026-12-12 · Status: draft, awaiting approval

## 1. Intent

A personal question bank for a 2nd-year medical student, used from now through comprehensive exams, clerkship (4th year) and the Philippine Physician Licensure Exam (PLE). The point is not storage but **competence**: understanding (explanations, why each option is right/wrong) and retention (spaced repetition, revisiting misses until they stick).

The whole effort has three phases, built in this order (agreed):

1. **PLE bank** — single-best-answer MCQs, spaced repetition, goals, progress. *(this document)*
2. **Clinical formats** — longer vignettes, image questions (ECG, X-ray, histology), multi-question case sets.
3. **OSCE simulation** — stepwise cases by ward (history → PE → assessment → plan), common to rare, scored against a checklist.

Phase 1 must not block phases 2–3 (see §6, `type` and `media` fields).

### Current state (github.com/sjeraldxx)

| Repo | What it is | Relevance |
|---|---|---|
| `plexus` | Year-level question bank, single HTML file, CSV import (`question,option_a..d,correct,rationale,coverage`), Export CSV + transfer file | Superseded by this app; its questions migrate in |
| `black` | PLE bank: 12 subjects, CSV pool per subject, random sittings, transfer file | Superseded by this app; its questions migrate in |
| `octave` | Reading log: 4 shiftings × 8 weeks × 7 courses, coverage, confidence | Stays separate (reading, not questions) |
| `ward-pocket` | Clerkship companion (H&P chart, SOAP, protocol cards), React/TanStack | Stays separate; may inform phase 3 |

The recurring pain in all of them: data lives only in one browser (`localStorage`); phone and iPad need manual transfer files; questions aren't in GitHub at all (only `plexus/sample-week.csv`, 3 items). This design fixes exactly that.

## 2. Goals, non-goals, anti-goals

**Goals**
- Use anytime, anywhere on iPhone and iPad, including offline (wards, weak signal).
- Adding questions takes one step: pick a CSV in the app, or ask Claude to add them.
- Every session is shaped by the user: scope (course / PLE subject / topic / random / weak spots / due) and size (any number, or a fixed set that must be finished).
- Every session ends with a review of what was missed, how to remember it, and when it will come back.
- Daily goal check-in (lock-in day vs light day), with weekly / monthly / yearly goal-vs-actual summaries.
- Coverage map: what's not started, in progress, mastered, weak; one tap to drill weak spots.

**Non-goals (phase 1)**
- Images, case sets, OSCE (phases 2–3).
- Other users, sharing, school LMS integration.
- An in-app question generator (Claude generates questions in chat; the app stores and drills them).

**Anti-goals — failure even if it "works"**
- Import friction that makes the bank stop growing.
- Lock-in: questions and history must stay plain files in GitHub, readable without the app.
- Unchecked AI content presented as fact. Every item carries a `verified` flag.
- Rewarding volume over retention (e.g. streaks that encourage clicking through).

## 3. Constraints

- Devices: iPhone + iPad, Safari, installed via *Add to Home Screen*.
- Cost: free. Hosting on GitHub Pages; no server.
- Owner is not a developer: no local build steps, no command line. Claude builds and maintains; deploys run on GitHub Actions.
- Source of truth: GitHub.

## 4. Approaches considered

| | Approach | Trade-off |
|---|---|---|
| **A ✔ chosen** | Installable web app (PWA) on GitHub Pages, data in GitHub | Free, one codebase for both devices, fully in GitHub, Claude can build/maintain. Weak spot: scheduled push reminders need a server → phase-1 fallback (§9). |
| B | Native iOS app | Best reminders and iCloud sync, but needs a Mac + Xcode + paid Apple developer account (or re-install every 7 days). Too much upkeep. |
| C | Anki + custom note type | Proven spaced repetition immediately, but goals, goal-vs-actual reports, weak-spot map and later OSCE don't fit; Anki add-ons don't run on iOS. |

Chosen by the user: **A**.

## 5. Architecture

- **Two repos** *(Claude's call — keeps personal data private without paid GitHub Pages)*:
  - `exam-bank-app` (public): the app code, served by GitHub Pages.
  - `exam-bank-data` (private): questions and study history. The app reads/writes it through the GitHub API using a fine-grained token scoped to this one repo, entered once per device.
- **Offline-first**: a service worker caches the app; questions and history live in IndexedDB on the device. Changes queue locally and sync when online.
- **Sync without conflicts**: study history is an *append-only event log* (each attempt / check-in is one line with a unique id). Phone and iPad each append; merging is a union by id. All derived state (schedule, mastery, summaries) is recomputed from the log, so nothing can get out of step.
- Framework and tooling: builder's choice, with deployment via GitHub Actions and no steps on the user's side.

## 6. Data (in `exam-bank-data`)

```
questions/
  <course-or-batch>.csv      # one file per import batch
history/
  attempts-YYYY-MM.jsonl      # one line per answered question
  checkins-YYYY.jsonl         # one line per daily goal check-in / session
flags/
  reported.jsonl              # "this question looks wrong" reports
```

**Question CSV — new format, "Exam Bank CSV v1"** *(designed by Claude at the owner's request; replaces the old templates)*. UTF-8, comma-separated, header row, fields with commas/quotes/line breaks in double quotes. Column order is fixed so AI output and hand edits line up:

```
id,subject,course,topic,bloom,stem,a,b,c,d,e,answer,explanation,why_wrong,hook,contrast,source,verified,shuffle,type,media
```

| column | required | rule |
|---|---|---|
| `id` | no | Blank on new items → app assigns `<SUBJECT>-<6 chars>` on import and writes it back. Never reused. |
| `subject` | yes | One code: `BIOCHEM` `ANAT` `PHYSIO` `PATH` `PHARMA` `MICRO` `LEGMED` `PEDIA` `OB` `IM` `SURG` `PCM` |
| `course` | no | School course, e.g. `Pharmacology 2` |
| `topic` | yes | Short, reused consistently, e.g. `Loop diuretics` (drives the coverage map) |
| `bloom` | yes | `remember` `understand` `apply` `analyze` `evaluate` `create`. First two = lower-order; rest = higher-order |
| `stem` | yes | The question / vignette |
| `a`–`d` | yes | Options |
| `e` | no | 5th option if wanted |
| `answer` | yes | One letter `A`–`E` |
| `explanation` | yes | Why the answer is right — the teaching point |
| `why_wrong` | no | Per-distractor notes: `A: … \| C: … \| D: …` |
| `hook` | no | Buzzword or mnemonic shown in review |
| `contrast` | no | Topic this is commonly confused with (feeds "confusion pairs") |
| `source` | no | Book/handout/page |
| `verified` | no | `Y` / `N` (default `N`) |
| `shuffle` | no | `Y` (default) shuffles options at display so answer position isn't memorized; `N` for "all of the above"-type items |
| `type` | no | `mcq` (default). Reserved: `image_mcq`, `case_set`, `osce` |
| `media` | no | Reserved for phase 2 (image file names) |

The importer also accepts the old Plexus/Black format (`question,option_a..d,correct,rationale,coverage`) and converts it (`coverage` → `topic`; subject/bloom prompted once per file).

Subject codes map to the 12 PLE subjects: Biochemistry; Anatomy & Histology; Physiology; Pathology; Pharmacology & Therapeutics; Microbiology & Parasitology; Legal Medicine, Jurisprudence & Ethics; Pediatrics; Obstetrics & Gynecology; Internal Medicine; Surgery; Preventive & Community Medicine. *(Claude's call; editable list in config.)*

A filled example ships as `questions/_example.csv`.

**Attempt event**: id, question id, timestamp, device, session id, chosen option, correct (bool), confidence (sure / unsure / guessed), time taken, mode.

## 7. Getting questions in

1. **In app**: *Import CSV* → pick from Files (or share sheet) → preview with validation (missing required fields, answer not among choices, duplicates by id or near-identical stem) → confirm → saved to `questions/` in the data repo.
2. **Via Claude**: once GitHub is connected to Claude, "add 50 cardio pharm questions to my bank" → Claude writes a CSV in the same format and commits it. The app picks it up on next sync.

3. **Migration (one time)**: the questions in Plexus and Black live only in each device's browser. On each device, use their existing *Export CSV* / transfer-file buttons; the new app's importer reads those files, converts them, and de-duplicates across devices. Old study history is not carried over (it lacks the per-attempt detail this app schedules from).

Questions are never edited inside the app in phase 1 except: toggle `verified`, and *Report a problem* (writes to `flags/`).

## 8. Studying

**Start screen**
1. **Check-in** (first session of the day): *Lock-in day* → set a goal (N questions, or "cover topic/subject X", or "clear all due reviews"); or *Light day* → no commitment, still counted.
2. **Scope**: Due reviews · Weak spots · Course · PLE subject · Topic(s) · Random (whole bank) · Unverified only. Filters combine (e.g. Pathology + higher-order Bloom).
3. **Size**: any number, or **Fixed set** — can be paused and resumed, but can't be finished early; an abandoned fixed set is recorded as such in summaries.
4. **Mode**: *Tutor* (feedback after each item) or *Exam* (timed, feedback at end; seconds-per-item configurable).

**Each question**: answer → rate confidence (sure / unsure / guessed) → in Tutor mode see the correct answer, rationale, per-option rationales, memory hook, and an optional "I confused this with…" (topic) tap.

**End-of-session review**
```
Session done: 18/25 (72%)
✗ 7 missed — tap to review (rationale + memory hook)
Weakest today: Renal pharm (2/6)
Misses return: tomorrow, then ~3 days, then ~1 week
[ Retry missed now ]  [ Done ]
```
Correct-but-guessed answers are treated like misses for scheduling.

**Spaced repetition**: FSRS (the open scheduler Anki now uses), fed by correctness + confidence. Every answered question gets a next-due date; *Due reviews* pulls from that.

## 9. Goals, reminders, progress

- **Goal vs actual**: per day (set vs done, lock-in vs light), rolled up weekly, monthly, yearly: questions done, accuracy, lock-in days kept, fixed sets finished/abandoned, reviews cleared.
- **Coverage map**: by PLE subject → topic, and by course → topic. Status per topic:
  - *Not started* — no attempts.
  - *In progress* — attempted, not yet mastered.
  - *Mastered* — ≥80% of the topic's questions answered correctly on ≥2 separate days, and recent accuracy ≥80%. *(Claude's thresholds; tunable.)*
  - *Weak* — recent accuracy <60% or repeated misses.
- **Confusions**: topic pairs from `contrast_with` and "I confused this with…" taps, listed under Weak spots.
- **Export weak spots**: one tap copies a short summary (weak topics + confusion pairs) to paste into Claude, which generates targeted and compare-and-contrast questions — closing the loop back to §7.
- **Reminders (phase 1)**: in-app banner on open ("Goal: 60 · done 20"); plus a one-time guided setup of an iOS Shortcuts daily automation / Calendar reminder that opens the app. True scheduled push notifications deferred (need a small server).

## 10. Phases 2–3 hooks

`type` and `media` columns exist from day one; the history log is format-agnostic; the coverage map is keyed by topic, so ward/case topics slot in later. OSCE cases will add a ward tag and a commonness tag (common → rare).

## 11. Left to the builder

UI framework and styling; exact FSRS parameters; IndexedDB schema; token storage approach (device-local only); visual design (clean, readable on phone in portrait and iPad in both orientations, dark mode).

## 12. Decided with the owner

- Personal app for iPhone + iPad; anytime/anywhere; not tied to school platforms.
- Session size: free choice or fixed set; scope: course, topic, random; end-of-session review of misses with how to remember them.
- Daily goal check-in (lock-in vs light day); weekly/monthly/yearly goal-vs-actual; coverage of courses and topics; drilling commonly missed/confused topics.
- PLE-style items first; clinical formats and OSCE simulation later, in that order.
- Approach A (installable web app on GitHub).
- New CSV format designed by Claude (§6).

## 13. Claude's calls (check these)

Two repos (public app, private data); FSRS scheduler; "guessed" counts as a miss; mastery/weak thresholds; subject codes; `shuffle` default on; Plexus/Black superseded and their questions migrated, Octave and Ward Pocket untouched; old study history not migrated; reminders via in-app banner + iOS Shortcuts in phase 1.
