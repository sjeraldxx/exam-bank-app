# Exam Bank Phase 1 (PLE Question Bank) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An installable, offline-first study app (iPhone + iPad) that drills PLE-style MCQs from CSV files in a private GitHub repo, schedules reviews with FSRS, and tracks daily goals, coverage and weak spots.

**Architecture:** Static PWA (Vite + Preact + TypeScript) in public repo `sjeraldxx/exam-bank-app`, deployed to GitHub Pages by Actions. Questions (CSV) and study history (append-only JSONL event files, one file per device per month) live in private repo `sjeraldxx/exam-bank-data`, read/written through the GitHub REST contents API with a fine-grained token stored on the device. Everything shown is derived from questions + events held in IndexedDB; sync is pull-all / push-own-file, so devices never conflict.

**Tech Stack:** Node 22, Vite 8, Preact 11 (`@preact/preset-vite`), TypeScript, Vitest + `@testing-library/preact` + `fake-indexeddb`, `papaparse` 5, `ts-fsrs` 6, `idb`, `vite-plugin-pwa` 2.

**Spec:** `docs/superpowers/specs/2026-12-12-exam-bank-design.md`

## Global Constraints

- Targets Safari on iOS/iPadOS, installed via *Add to Home Screen*; must work fully offline after first load.
- Free: GitHub Pages + GitHub API only, no server.
- Owner runs no commands: build/deploy only via GitHub Actions on push to `main`.
- Source of truth is GitHub; the app never stores questions anywhere it can't re-download them from.
- CSV header (exact order): `id,subject,course,topic,bloom,stem,a,b,c,d,e,answer,explanation,why_wrong,hook,contrast,source,verified,shuffle,type,media`
- Required columns: `subject, topic, bloom, stem, a, b, c, d, answer, explanation`.
- Subject codes: `BIOCHEM ANAT PHYSIO PATH PHARMA MICRO LEGMED PEDIA OB IM SURG PCM`.
- Bloom: `remember understand apply analyze evaluate create`; first two = lower-order.
- `verified` default `N`; `shuffle` default `Y`; `type` default `mcq`.
- Generated ids: `<SUBJECT>-<6 chars [a-z0-9]>`, never reused.
- Rating map: wrong or `guessed` → Again; correct + `unsure` → Hard; correct + `sure` → Good.
- Mastered: ≥80% of topic's questions answered correctly on ≥2 distinct local days AND recent accuracy (last 20 attempts in topic) ≥80%. Weak: ≥5 recent attempts with accuracy <60%, OR ≥3 misses in the topic in the last 14 days. Weak takes precedence.
- Days are local calendar days (device time zone); weeks start Monday.
- Exam mode default 60 s per item, configurable.
- Dark mode; readable in iPhone portrait and iPad both orientations.

## Review Focus

1. **CSV saved by Excel / Google Sheets / AI chats** — BOM, CRLF, smart quotes, quoted commas and line breaks, trailing empty rows → parses identically to a clean file (Task 3 test `parses messy real-world csv`).
2. **Studying offline on both devices in the same month, then syncing** → no event lost or duplicated (Task 6 test `two devices same month merge`).
3. **Missing/expired token or no network** → app still opens, studies from cache, shows "Not synced — tap to fix"; never blanks the bank (Task 10 test `sync failure keeps local data`).
4. **Importing the same file twice, or a question deleted from CSV that has history** → no duplicates; orphaned history ignored in stats without crashing (Task 3 test `re-import is idempotent`, Task 8 test `ignores attempts for unknown questions`).
5. **A filter that matches zero questions, or a fixed set larger than the pool** → clear message / set capped to pool size, never an empty quiz (Task 6 test `empty pool` and `caps to pool`).

---

## File Structure (`exam-bank-app`)

```
.github/workflows/deploy.yml     build + test + deploy Pages
index.html, vite.config.ts, tsconfig.json, package.json
public/icons/                    PWA icons 192/512 + apple-touch-icon
src/main.tsx                     mount + SW registration
src/app.tsx                      router (hash-based) + top nav
src/domain/types.ts              all shared types
src/domain/config.ts             subjects, bloom, thresholds, defaults
src/csv/bank.ts                  parse/validate/serialize v1, ids
src/csv/legacy.ts                Plexus/Black CSV + transfer JSON → v1 rows
src/events/log.ts                event constructors, merge, jsonl (de)serialize
src/srs/scheduler.ts             FSRS wrapper over the event log
src/session/select.ts            pick questions for a session, option shuffle
src/session/engine.ts            session state machine
src/stats/coverage.ts            topic status, confusion pairs
src/stats/summary.ts             goal-vs-actual by day/week/month/year, weak-spot export
src/store/db.ts                  IndexedDB: questions, events, outbox, settings
src/sync/github.ts               contents API client
src/sync/sync.ts                 pull/push orchestration
src/ui/*.tsx                     screens (Tasks 11–13)
tests/**                         mirrors src/
```

---

### Task 1: Repo scaffold, CI deploy, PWA shell

**Files:** Create everything at repo root listed above except `src/**` beyond `main.tsx`, `app.tsx`; `tests/app.test.tsx`.

**Interfaces:** Produces `App` component (default export of `src/app.tsx`); `npm test` runs Vitest (jsdom); `npm run build` outputs `dist/`.

- [ ] **Step 1: Write the failing test** `tests/app.test.tsx`: `render(<App/>)` → `screen.getByText('Exam Bank')` exists.
- [ ] **Step 2: Run** `npm test` → FAIL (App missing).
- [ ] **Step 3: Implement** Vite + Preact + TS project; `vite.config.ts` with `base: '/exam-bank-app/'`, `VitePWA({ registerType: 'autoUpdate', manifest: { name: 'Exam Bank', short_name: 'Exam Bank', display: 'standalone', theme_color: '#111418', background_color: '#111418', icons: [192, 512] }, workbox: { globPatterns: ['**/*.{js,css,html,svg,png}'] } })`; `index.html` with `apple-mobile-web-app-capable` and apple-touch-icon; `App` renders header "Exam Bank". `deploy.yml`: on push to `main` → `npm ci && npm test && npm run build` → `actions/deploy-pages`.
- [ ] **Step 4: Run** `npm test` and `npm run build` → PASS, `dist/manifest.webmanifest` and `dist/sw.js` exist.
- [ ] **Step 5: Commit** `feat: scaffold PWA with Pages deploy`.

### Task 2: Domain types and config

**Files:** Create `src/domain/types.ts`, `src/domain/config.ts`, `tests/domain/config.test.ts`.

**Interfaces — Produces:**
```ts
type Letter = 'A'|'B'|'C'|'D'|'E'
type SubjectCode = 'BIOCHEM'|'ANAT'|'PHYSIO'|'PATH'|'PHARMA'|'MICRO'|'LEGMED'|'PEDIA'|'OB'|'IM'|'SURG'|'PCM'
type Bloom = 'remember'|'understand'|'apply'|'analyze'|'evaluate'|'create'
interface Question { id: string; subject: SubjectCode; course: string; topic: string; bloom: Bloom;
  stem: string; options: Partial<Record<Letter,string>>; answer: Letter; explanation: string;
  whyWrong: Partial<Record<Letter,string>>; hook: string; contrast: string; source: string;
  verified: boolean; shuffle: boolean; type: 'mcq'; media: string; file: string }
type Confidence = 'sure'|'unsure'|'guessed'
type Goal = { kind:'count'; n:number } | { kind:'topics'; topics:string[] } | { kind:'clearDue' }
type Event =
 | { kind:'attempt'; id:string; at:string; device:string; sessionId:string; qid:string; chosen:Letter|null;
     correct:boolean; confidence:Confidence; ms:number; mode:'tutor'|'exam'; confusedWith?:string; wasDue:boolean }
 | { kind:'checkin'; id:string; at:string; device:string; date:string; dayType:'lockin'|'light'; goal?:Goal }
 | { kind:'session'; id:string; at:string; device:string; sessionId:string; status:'finished'|'abandoned'; fixed:boolean; size:number }
 | { kind:'verify'; id:string; at:string; device:string; qid:string; verified:boolean }
 | { kind:'flag'; id:string; at:string; device:string; qid:string; note:string }
```
`config.ts`: `SUBJECTS: Record<SubjectCode,{name:string}>` (names per spec §6, using "Pediatrics & Nutrition", "Medicine" for IM, "Preventive Medicine & Public Health" for PCM), `BLOOM_LOWER = ['remember','understand']`, `THRESHOLDS = { masteredShare:0.8, masteredDays:2, masteredAcc:0.8, recentN:20, weakAcc:0.6, weakMinAttempts:5, weakMisses:3, weakWindowDays:14 }`, `EXAM_SECONDS_DEFAULT = 60`, `localDate(d: Date): string` (YYYY-MM-DD in device zone), `weekStart(date: string): string` (Monday).

- [ ] **Step 1: Test** `localDate(new Date(2026,11,12,23,59))==='2026-12-12'`; `weekStart('2026-12-13')==='2026-12-07'` (Sunday → previous Monday); `Object.keys(SUBJECTS).length===12`.
- [ ] **Step 2–4:** run fail → implement → run pass.
- [ ] **Step 5: Commit** `feat: domain types and config`.

### Task 3: CSV v1 parse, validate, serialize

**Files:** Create `src/csv/bank.ts`, `tests/csv/bank.test.ts`, `tests/fixtures/messy.csv` (BOM + CRLF + smart quotes + quoted comma + quoted newline + trailing blank lines), `tests/fixtures/valid.csv` (copy of spec `_example.csv`).

**Interfaces — Produces:**
```ts
interface RowError { row: number; column?: string; message: string }
interface ParseResult { questions: Question[]; errors: RowError[]; assignedIds: string[] }
parseBank(text: string, file: string, existingIds: Set<string>, rand?: () => number): ParseResult
serializeBank(questions: Question[]): string   // exact header order, RFC4180 quoting, LF, UTF-8 no BOM
makeId(subject: SubjectCode, taken: Set<string>, rand?: () => number): string
mergeQuestions(current: Question[], incoming: Question[]): { merged: Question[]; added: number; updated: number }
```
Validation errors (row skipped, others kept): missing required column value; unknown subject code (case-insensitive accepted, stored uppercase); unknown bloom; `answer` not A–E or pointing at an empty option; fewer than 4 options. Missing header column → single file-level error (row 0), no questions.

- [ ] **Step 1: Tests**
  - `parses valid example`: 3 questions, 0 errors, all 3 get ids matching `/^ANAT-[a-z0-9]{6}$/`, `assignedIds.length===3`, q2 `whyWrong.B` starts with `supracondylar`.
  - `parses messy real-world csv`: same question content as valid fixture; `stem` with embedded newline preserved; no BOM in first header.
  - `rejects bad rows`: answer `F` → error `{row:2, column:'answer'}`; other rows still parsed.
  - `serialize round-trips`: `parseBank(serializeBank(qs))` deep-equals `qs` (ignoring `file`).
  - `re-import is idempotent`: `mergeQuestions(qs, qs)` → `added===0, updated===0`; same id with changed stem → `updated===1`.
- [ ] **Step 2–4:** fail → implement with `papaparse` (`header:true, skipEmptyLines:'greedy'`), normalize smart quotes only in delimiters (papaparse handles), strip BOM → pass.
- [ ] **Step 5: Commit** `feat: CSV v1 parse/serialize`.

### Task 4: Legacy import (Plexus/Black)

**Files:** Create `src/csv/legacy.ts`, `tests/csv/legacy.test.ts`, fixtures `plexus.csv` (= `plexus/sample-week.csv`), `plexus-transfer.json`, `black-transfer.json`.

**Interfaces — Consumes:** `Question`, `makeId`. **Produces:**
```ts
type LegacyKind = 'plexus-csv'|'plexus-json'|'black-json'|'v1'|'unknown'
detectKind(text: string): LegacyKind
convertLegacy(text: string, kind: LegacyKind, defaults: { subject: SubjectCode; bloom: Bloom; course?: string }, file: string): ParseResult
```
Mappings: Plexus CSV `question→stem, option_a..d→a..d, correct (A–D | 1–4 | option text)→answer, rationale→explanation, coverage→topic`. Plexus JSON `{exportedAt, courses[{id,name,code}], questions[{stem,options[],correctIndex,rationale,coverage,courseId,sample}]}`: skip `sample:true`; `course` = course `name`. Black JSON `{exportedAt, subjects?, questions[{stem,options[],correctIndex,rationale,subjectId}]}`; subject map `physio→PHYSIO path→PATH biochem→BIOCHEM anat→ANAT micro→MICRO obgyn→OB peds→PEDIA preven→PCM pharma→PHARMA med→IM surg→SURG legal→LEGMED`, unknown → `defaults.subject`; `topic` = subject name when absent. All converted items `verified:false`.

- [ ] **Step 1: Tests** `detectKind` on each fixture; plexus CSV → 3 questions, `answer` B/B/C, topic `Upper limb`; `correct: "2"` → `B`; `correct: "Serratus anterior"` → `B`; plexus JSON skips sample items; black `subjectId:'peds'` → `PEDIA`.
- [ ] **Step 2–4:** fail → implement → pass.
- [ ] **Step 5: Commit** `feat: import Plexus and Black exports`.

### Task 5: Event log

**Files:** Create `src/events/log.ts`, `tests/events/log.test.ts`.

**Interfaces — Produces:**
```ts
newId(): string                                   // crypto.randomUUID()
toJsonl(events: Event[]): string; fromJsonl(text: string): Event[]   // skips malformed lines
mergeEvents(...lists: Event[][]): Event[]         // union by id, sorted by `at`
eventFilePath(device: string, at: string): string // `history/<device>/<YYYY-MM>.jsonl`
verifiedOverlay(events: Event[]): Map<string, boolean>  // latest verify per qid wins
```
- [ ] **Step 1: Tests** round-trip jsonl; malformed line skipped; `mergeEvents(a, b, a)` has no dupes and is time-sorted; `eventFilePath('ipad','2026-12-12T01:00:00Z')==='history/ipad/2026-12.jsonl'`; overlay: later `verified:false` overrides earlier `true`.
- [ ] **Step 2–4, 5:** fail → implement → pass → commit `feat: event log`.

### Task 6: Scheduler, question selection, sync-merge safety

**Files:** Create `src/srs/scheduler.ts`, `src/session/select.ts`, `tests/srs/scheduler.test.ts`, `tests/session/select.test.ts`.

**Interfaces — Consumes:** `Event`, `Question`. **Produces:**
```ts
interface CardState { due: Date; reps: number; lapses: number; lastAt?: Date }
toRating(correct: boolean, c: Confidence): Rating          // ts-fsrs Rating, per Global Constraints
buildSchedule(events: Event[]): Map<string, CardState>     // replays attempts in `at` order via fsrs().next
dueIds(schedule: Map<string,CardState>, now: Date): string[]
type Scope = { kind:'due' } | { kind:'weak' } | { kind:'random' } | { kind:'unverified' }
  | { kind:'filter'; subjects?: SubjectCode[]; courses?: string[]; topics?: string[]; bloom?: 'lower'|'higher' }
selectQuestions(bank: Question[], scope: Scope, count: number, ctx: { schedule: Map<string,CardState>; weakTopics: Set<string>; now: Date; rand: () => number }): Question[]
displayOrder(q: Question, rand: () => number): Letter[]    // shuffled present options unless q.shuffle === false
```
Selection order within scope: overdue first (oldest due), then never-seen, then rest, random within each band; result length `min(count, pool)`.

- [ ] **Step 1: Tests**
  - `toRating`: (false,'sure')→Again; (true,'guessed')→Again; (true,'unsure')→Hard; (true,'sure')→Good.
  - `missed item due next day`: one Again attempt at T → due ≤ T+1 day.
  - `two devices same month merge`: events from device A and B interleaved via `mergeEvents` give same schedule regardless of list order.
  - `empty pool`: filter matching nothing → `[]`.
  - `caps to pool`: count 50, pool 7 → 7.
  - `displayOrder` with `shuffle:false` returns `['A','B','C','D']`; with 5 options and seeded rand returns a permutation of all 5.
- [ ] **Step 2–5:** fail → implement → pass → commit `feat: FSRS schedule and question selection`.

### Task 7: Session engine

**Files:** Create `src/session/engine.ts`, `tests/session/engine.test.ts`.

**Interfaces — Consumes:** `Question`, `displayOrder`, `newId`. **Produces:**
```ts
interface SessionConfig { questions: Question[]; mode: 'tutor'|'exam'; fixed: boolean; secondsPerItem: number; device: string; dueIds: Set<string> }
interface SessionState { id: string; index: number; orders: Letter[][]; answers: (AttemptDraft|null)[]; status: 'active'|'paused'|'finished'|'abandoned'; startedAt: number }
interface AttemptDraft { chosen: Letter|null; confidence?: Confidence; ms: number; confusedWith?: string }
startSession(cfg: SessionConfig, rand: () => number, now: number): SessionState
answer(s: SessionState, cfg: SessionConfig, chosen: Letter|null, now: number): SessionState
rateConfidence(s: SessionState, c: Confidence): SessionState
markConfused(s: SessionState, topic: string): SessionState
next(s: SessionState): SessionState
canEnd(s: SessionState, cfg: SessionConfig): boolean          // fixed → only when all answered
finish(s: SessionState, cfg: SessionConfig, nowIso: string): { state: SessionState; events: Event[] }  // attempts + session event
abandon(s: SessionState, cfg: SessionConfig, nowIso: string): { state: SessionState; events: Event[] } // status 'abandoned'
reviewItems(s: SessionState, cfg: SessionConfig): { question: Question; draft: AttemptDraft; correct: boolean }[]  // wrong or guessed only
```
Exam mode: `answer` with `chosen:null` represents timeout; confidence defaults to `'guessed'` if not rated.

- [ ] **Step 1: Tests** fixed set `canEnd` false until last answered; non-fixed `canEnd` true anytime; `finish` emits one attempt per answered item with `wasDue` set from `cfg.dueIds`, plus one `session` event `status:'finished'`; `abandon` on a fixed set emits answered attempts + `status:'abandoned'`; `reviewItems` includes correct-but-guessed.
- [ ] **Step 2–5:** fail → implement → pass → commit `feat: session engine`.

### Task 8: Coverage, confusions, summaries, weak-spot export

**Files:** Create `src/stats/coverage.ts`, `src/stats/summary.ts`, tests for each.

**Interfaces — Produces:**
```ts
type TopicStatus = 'not_started'|'in_progress'|'mastered'|'weak'
topicStatuses(bank: Question[], events: Event[], now: Date): Map<string, { status: TopicStatus; subject: SubjectCode; course: string; answered: number; total: number; recentAcc: number }>
confusionPairs(bank: Question[], events: Event[]): { a: string; b: string; count: number }[]   // from q.contrast on misses + confusedWith
type Period = 'week'|'month'|'year'
summarize(events: Event[], period: Period, anchorDate: string): { from: string; to: string; questions: number; accuracy: number;
  lockinDays: number; lockinKept: number; goalTotal: number; fixedFinished: number; fixedAbandoned: number; reviewsCleared: number;
  days: { date: string; dayType?: 'lockin'|'light'; goal?: Goal; done: number; kept?: boolean }[] }
weakSpotExport(statuses: ReturnType<typeof topicStatuses>, pairs: ReturnType<typeof confusionPairs>): string
```
Goal kept: `count` → attempts that day ≥ n; `topics` → every question in those topics attempted that day or earlier; `clearDue` → no due ids left at end of day (computed from schedule at 23:59 local). Export text: `Weak topics (subject): …\nConfusion pairs: A vs B (×n)…\nPlease write 10 PLE-style questions per weak topic and 5 compare-and-contrast questions per pair in Exam Bank CSV v1.`

- [ ] **Step 1: Tests** each status threshold from Global Constraints at its boundary (e.g. 79% share → in_progress, 80% on 2 days + 80% recent → mastered; 3 misses in 14 days → weak even with 70% acc); `ignores attempts for unknown questions`; week summary anchored on `2026-12-13` spans `2026-12-07..2026-12-13`; lock-in day with goal count 10 and 12 attempts → kept; export lists pair `Nephritic syndrome vs Nephrotic syndrome (×2)`.
- [ ] **Step 2–5:** fail → implement → pass → commit `feat: coverage and summaries`.

### Task 9: Local store

**Files:** Create `src/store/db.ts`, `tests/store/db.test.ts` (uses `fake-indexeddb/auto`).

**Interfaces — Produces:**
```ts
openStore(name?: string): Promise<Store>
interface Store {
  getQuestions(): Promise<Question[]>; putQuestions(qs: Question[]): Promise<void>; replaceFile(file: string, qs: Question[]): Promise<void>
  getEvents(): Promise<Event[]>; addEvents(evs: Event[], outbox: boolean): Promise<void>   // outbox=true for locally created
  getOutbox(): Promise<Event[]>; clearOutbox(ids: string[]): Promise<void>
  getSettings(): Promise<Settings>; setSettings(p: Partial<Settings>): Promise<void>
}
interface Settings { token?: string; owner: string; repo: string; device: string; examSeconds: number; lastSync?: string; lastSyncError?: string }
```
Defaults: `owner:'sjeraldxx', repo:'exam-bank-data', device:''` (set on first run), `examSeconds: 60`.

- [ ] **Step 1: Tests** add events twice with same ids → stored once; outbox lists only `outbox:true` events and clears by id; `replaceFile` removes questions of that file not in new list.
- [ ] **Step 2–5:** fail → implement with `idb` → pass → commit `feat: IndexedDB store`.

### Task 10: GitHub sync

**Files:** Create `src/sync/github.ts`, `src/sync/sync.ts`, tests with mocked `fetch`.

**Interfaces — Produces:**
```ts
class GitHub { constructor(token: string, owner: string, repo: string)
  list(path: string): Promise<{ path: string; sha: string; type: 'file'|'dir' }[]>   // 404 → []
  get(path: string): Promise<{ text: string; sha: string } | null>
  put(path: string, text: string, message: string, sha?: string): Promise<string> }  // returns new sha; UTF-8 base64
sync(store: Store, gh: GitHub, now: Date): Promise<{ pulledQuestions: number; pulledEvents: number; pushed: number }>
importToRepo(store: Store, gh: GitHub, fileName: string, result: ParseResult): Promise<void>  // writes questions/<fileName>.csv with ids filled, then local
```
Sync: list `questions/*.csv` → parse each → `replaceFile`; list `history/*/` → fetch all `.jsonl` → `addEvents(…, false)`; group outbox by `eventFilePath(settings.device, at)` → get + append + put (on 409 refetch and retry once) → `clearOutbox`. On any error: set `lastSyncError`, keep all local data, rethrow typed `SyncError('auth'|'network'|'conflict'|'unknown')`.

- [ ] **Step 1: Tests** pull builds questions from two CSVs; push appends to existing month file preserving prior lines; 409 then success → one retry; `sync failure keeps local data`: fetch rejects → questions/events unchanged, `lastSyncError` set, error kind `'network'`; 401 → kind `'auth'`.
- [ ] **Step 2–5:** fail → implement → pass → commit `feat: GitHub sync`.

### Task 11: Study screens — Home/check-in, Setup, Question, Review

**Files:** Create `src/ui/Home.tsx`, `src/ui/Setup.tsx`, `src/ui/Quiz.tsx`, `src/ui/Review.tsx`, `src/ui/state.ts` (app context: store, bank, events, schedule, derived stats, `record(events)` which writes to store with outbox and triggers background sync); tests in `tests/ui/`.

**Interfaces — Consumes:** Tasks 6–10. Routes: `#/`, `#/setup`, `#/quiz`, `#/review`.

Behavior (spec §8): Home shows today's check-in card if none today (Lock-in → goal picker: count / topics / clear due; Light → no goal), else today's progress "Goal 60 · done 20" banner + due count + "Fix my weak spots" + "Start session". Setup: scope chips (Due, Weak spots, Random, Unverified, Filter: subject/course/topic/bloom lower-higher), size (stepper or "Fixed set" toggle), mode (Tutor/Exam). Quiz: stem, options in `displayOrder`, then confidence buttons (Sure / Unsure / Guessed); Tutor shows answer, explanation, `why_wrong` for chosen + correct, hook, "I confused this with…" (topic picker), "Report a problem" (flag event), unverified badge, verify toggle; Exam shows timer, no feedback until end. Fixed set: no "End" button until done; "Pause" and "Abandon (counts as abandoned)". Review: score, missed list with explanation + hook, weakest topic today, "These come back: <next due dates>", "Retry missed now", "Done".

- [ ] **Step 1: Tests** (Testing Library, store seeded from `valid.csv`): check-in Lock-in with count 2 writes a `checkin` event; full tutor session of 3 with one wrong → Review lists exactly that one with its hook; fixed set hides End until last answer; empty filter shows "No questions match — try widening the filter."
- [ ] **Step 2–5:** fail → implement → pass → commit `feat: study screens`.

### Task 12: Progress, Import, Settings screens

**Files:** Create `src/ui/Progress.tsx`, `src/ui/Import.tsx`, `src/ui/Settings.tsx`, tests.

Behavior: **Progress** — Week/Month/Year tabs from `summarize` (goal vs done per day as bars, lock-in kept x/y, fixed finished/abandoned); coverage map grouped by subject → topic with status chips and counts, switchable to group by course; Weak spots + confusion pairs list; "Copy weak spots for Claude" (clipboard `weakSpotExport`). **Import** — file input (`accept=".csv,.json,text/csv,application/json"`) → `detectKind` → for legacy, ask subject/bloom/course defaults → preview table (count, errors by row) → "Add to bank" → `importToRepo`. **Settings** — token entry (with link + 4-step instructions for creating a fine-grained token: repo `exam-bank-data` only, Contents read/write), device name, exam seconds, "Sync now" + last sync / error, "Daily reminder" guide (iOS Shortcuts: Automation → Time of Day → Open URL `https://sjeraldxx.github.io/exam-bank-app/`), "Export all data" (zip-free: download questions CSV + events jsonl).

- [ ] **Step 1: Tests** Progress shows week range label `Dec 7 – Dec 13`; importing `plexus.csv` with subject ANAT previews 3 items and 0 errors; Settings without token shows "Not synced — add your GitHub token".
- [ ] **Step 2–5:** fail → implement → pass → commit `feat: progress, import, settings`.

### Task 13: Data repo, deploy, device check

**Files:** In new private repo `sjeraldxx/exam-bank-data`: `README.md` (format reference = spec §6 table + how to add questions), `questions/_example.csv`, `history/.gitkeep`. In app repo: enable Pages (Actions source), `README.md`.

- [ ] **Step 1:** Create `exam-bank-app` (public) and `exam-bank-data` (private); push. *(Confirm with owner before creating repos.)*
- [ ] **Step 2:** Push app `main` → Actions green → `https://sjeraldxx.github.io/exam-bank-app/` loads.
- [ ] **Step 3: Verify in browser** (desktop, iPhone-size viewport): first load, add token, sync pulls 3 example questions; complete a 3-question tutor session; reload offline (DevTools offline) → app opens and session works; back online → `history/<device>/2026-12.jsonl` appears in data repo.
- [ ] **Step 4: Owner check on iPhone + iPad**: Add to Home Screen on both, same token, different device names; answer on each; sync both; Progress shows both devices' attempts.
- [ ] **Step 5: Commit** docs; tag `v1.0.0`.
