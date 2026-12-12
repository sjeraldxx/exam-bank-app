# Exam Bank Phases 2–3 (Clinical formats + OSCE) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add image questions, case sets and in-app OSCE stations (scripted patient + optional Practice with Claude) to the live Exam Bank app, plus 12 starter stations.

**Architecture:** Extends phase 1 without breaking it: CSV v1.1 adds a trailing `case` column and real `type`/`media` values; new data folders (`media/`, `cases/`, `osce/`) are pulled by the same sync and cached in IndexedDB (DB v2). OSCE is a pure engine (`src/osce/*`) driving new screens; results are a new `osce` event kind in the same history log.

**Tech Stack:** unchanged (Vite, Preact, TS, Vitest, papaparse, ts-fsrs, idb, vite-plugin-pwa).

**Spec:** `docs/superpowers/specs/2026-12-12-exam-bank-phase2-3-design.md` (phase 1 spec still binding for everything not changed).

## Global Constraints

- Phase 1 CSVs (21 columns, no `case`), history files and devices must keep working unchanged.
- No paid API; everything offline-capable; Practice with Claude only copies text.
- Images: `media/<subject-lowercase>/<name>.jpg`, ≤ 1400 px long edge, ~≤ 300 KB; every image has a `media/credits.csv` row `file,title,author,license,license_url,source_url,retrieved`; licenses limited to CC0, PD, CC BY, CC BY-SA.
- CSV v1.1 header: `id,subject,course,topic,bloom,stem,a,b,c,d,e,answer,explanation,why_wrong,hook,contrast,source,verified,shuffle,type,media,case`; `type` ∈ `mcq|image_mcq|case_q`; `media` paths separated by `|`.
- `cases/*.csv` header: `case,title,text,media`.
- Station JSON per spec §6.1; wards `IM|PEDIA|OB|SURG|FCM|PSYCH`; types `history|pe|data|management|counseling`; commonness `common|uncommon|rare`; sections `history|pe|data|assessment|plan|counseling|communication`; revealable = `history|pe|data`.
- Default station length 8 minutes; redo when score < 70% or any critical miss, due 3 days after the attempt.
- Patient language: English with some Bisaya; triggers understand English, Bisaya and Tagalog.
- Score = ticked items / total items; critical misses reported separately.

## Review Focus

1. **Old 21-column CSV after the upgrade** → parses exactly as before, serializes without inventing data (Task 2 test `v1 file still parses`).
2. **Question references an image that isn't downloaded (offline, deleted, or over quota)** → question skipped offline with a clear note, never a broken image (Task 4 test `skips questions whose media is missing`, Task 7 test `missing image shows note`).
3. **Case set larger than the requested count, or a case with a missing/extra row** → whole set delivered in file order, never split; orphan `case` id with no `cases/` text still plays without the pinned text (Task 4 tests).
4. **Malformed station JSON in the repo** → that station is skipped and reported in Settings' file problems; others load (Task 8 test `rejects bad station`, Task 6 sync test).
5. **Typing in the encounter that matches nothing, or matches an already-revealed item** → fallback line / repeated answer, never a crash or a wrong reveal (Task 8 matcher tests).

---

## File Structure (new or changed)

```
src/domain/types.ts         + QuestionType, Case, Credit, Station, StationItem, OsceEvent, Goal{kind:'osce'}
src/csv/bank.ts             v1.1 columns (media[], case, type)
src/csv/cases.ts            parseCases, parseCredits
src/session/select.ts       case groups, qtypes filter, media availability
src/session/engine.ts       itemStartedAt (pause-safe exam timer)
src/store/db.ts             DB v2: media, cases, credits, stations stores
src/sync/github.ts          getRaw(path) -> Blob, listTree(prefix)
src/sync/sync.ts            pull cases/credits/stations/media
src/osce/station.ts         parseStation (validation)
src/osce/match.ts           normalize, SYNONYMS, matchItem
src/osce/engine.ts          OSCE state machine + result event
src/osce/claude.ts          claudePrompt(station)
src/stats/osce.ts           osceSummary, redoList
src/stats/summary.ts        osce goal kind
src/ui/MediaImage.tsx       cached image + credit + zoom viewer
src/ui/Quiz.tsx, Setup.tsx  case text, images, question-type chips
src/ui/Osce*.tsx            picker, brief, encounter, write-up, results
src/ui/Progress.tsx, Home.tsx, Review.tsx, Settings.tsx (small changes)
data repo: osce/<ward>/*.json (12), README.md formats
```

---

### Task 1: Phase 1 carry-overs

**Files:** Modify `src/session/engine.ts`, `src/ui/Quiz.tsx`, `src/ui/Review.tsx`; tests `tests/session/engine.test.ts`, `tests/ui/study.test.tsx`.
**Produces:** `SessionState.itemStartedAt: number[]` (ms epoch when each item was first shown; set by `startSession` for item 0 and by `next` for the new index if unset). `remainingSeconds(s, cfg, now): number`.

- [ ] Test `exam time keeps running across pause`: start exam (60 s), `next` at t=0, `remainingSeconds` at t=20 000 → 40; after a simulated pause/resume (state reused) at t=50 000 → 10.
- [ ] Test `review without a session returns home without warnings`: render with route `review` and no review → Home visible, no "Cannot update a component while rendering" console error.
- [ ] Fail → implement (Quiz timer uses `remainingSeconds`; Review redirects in `useEffect`) → pass → commit `fix: pause-safe exam timer; review redirect in effect`.

### Task 2: CSV v1.1 (type, media list, case)

**Files:** `src/domain/types.ts`, `src/csv/bank.ts`, tests `tests/csv/bank.test.ts`, fixture `tests/fixtures/v11.csv` (2 image_mcq, 3 case_q rows of case `CASE-acs-1`).
**Produces:** `Question.type: 'mcq'|'image_mcq'|'case_q'`, `Question.media: string[]`, `Question.case: string`; `HEADER` gains `'case'`.

- [ ] Tests: `v1 file still parses` (valid.csv → `media: []`, `case: ''`, type `mcq`; `serializeBank` round-trips and now writes 22 columns); `parses v1.1` (media `"media/im/a.jpg|media/im/b.jpg"` → 2 paths, `case` kept); `image_mcq without media is an error {column:'media'}`; `unknown type is an error {column:'type'}`; `media path outside media/ is an error`.
- [ ] Fail → implement → pass (whole suite; fix call sites that read `q.media` as string) → commit `feat: CSV v1.1`.

### Task 3: Cases and credits files

**Files:** `src/csv/cases.ts`, `tests/csv/cases.test.ts`.
**Produces:** `interface Case { id; title; text; media: string[]; file }`, `interface Credit { file; title; author; license; licenseUrl; sourceUrl; retrieved }`; `parseCases(text, file): { cases: Case[]; errors: RowError[] }`; `parseCredits(text): { credits: Map<string, Credit>; errors: RowError[] }`; `ALLOWED_LICENSES = /^(CC0|Public domain|PD|CC BY( \d\.\d)?|CC BY-SA( \d\.\d)?)/i`.
- [ ] Tests: parse 2 cases; missing `text` → row error; credits row with `CC BY-NC 4.0` → error `{column:'license'}`; duplicate case id → error.
- [ ] Fail → implement → pass → commit `feat: cases and credits files`.

### Task 4: Selection with case sets, type filter, media availability

**Files:** `src/session/select.ts`, `tests/session/select.test.ts`.
**Consumes:** Task 2 fields. **Produces:** `Scope.filter` gains `qtypes?: ('image'|'case')[]`; `SelectCtx` gains `hasMedia?: (path: string) => boolean`; `selectQuestions` keeps case groups.
- [ ] Tests: `case set is delivered whole and in file order` (pool has a 3-question case, count 2 → result contains all 3 contiguous in row order); `case set never split across the cap` (count 4 with a 3-set + singles → 3-set + ≥1 single, set intact); `skips questions whose media is missing` (hasMedia false → image_mcq excluded); `qtypes image filter`; `orphan case id still plays`.
- [ ] Fail → implement: group by `case` (non-empty) keeping file row order (`bank` order), pick units (single or group) by the existing overdue/unseen/rest bands using the earliest-due member, stop when count reached, allow overshoot only by the last group → pass → commit `feat: case-aware selection`.

### Task 5: Store v2

**Files:** `src/store/db.ts`, `tests/store/db.test.ts`.
**Produces:** DB version 2 (upgrade keeps v1 stores); `putCases(file, cases)`, `getCases()`; `setCredits(map)`, `getCredits()`; `putStations(stations)`, `replaceStationFile(file, station|null)`, `getStations()`; `putMedia(path, sha, blob)`, `getMedia(path): Promise<Blob|null>`, `mediaIndex(): Promise<Map<path, sha>>`, `deleteMedia(path)`.
- [ ] Tests: `v1 database upgrades without losing questions/events` (open v1 schema via `openDB(name,1)`, write, then `openStore(name)`); media round-trip; replaceStationFile null removes.
- [ ] Fail → implement → pass → commit `feat: store v2`.

### Task 6: Sync of cases, credits, stations, media

**Files:** `src/sync/github.ts`, `src/sync/sync.ts`, `tests/sync/sync.test.ts`, `tests/helpers/fakeGithub.ts` (binary files + raw Accept).
**Consumes:** Tasks 3, 5, 8 (`parseStation`). **Produces:** `GitHub.getRaw(path): Promise<Blob>`, `GitHub.listTree(prefix): Promise<{path, sha, type}[]>` (recursive via contents API).
- [ ] Tests: pulls `cases/*.csv`, `media/credits.csv`, `osce/**/*.json`; downloads only media referenced by questions or stations; skips media whose sha is unchanged (no second GET); removes cached media no longer referenced; bad station JSON → skipped + listed in `fileProblems`; a media download failure doesn't fail the sync (file problem instead).
- [ ] Fail → implement → pass → commit `feat: sync media, cases, stations`.

### Task 7: Image and case UI in questions

**Files:** `src/ui/MediaImage.tsx`, `src/ui/Quiz.tsx`, `src/ui/Review.tsx`, `src/ui/Setup.tsx`, `src/ui/state.ts` (load cases, credits, media index into `Data`), `src/styles.css`, tests `tests/ui/clinical.test.tsx`.
**Produces:** `<MediaImage path credit? />` (object URL from store, revoked on unmount; tap → full-screen dialog with pinch-zoom via CSS `touch-action: pinch-zoom` and a close button; credit line "title — author, license" linking `sourceUrl`).
- [ ] Tests: image question shows image + credit text; `missing image shows note` ("Image not available offline yet — sync once online"); case question shows case title and text pinned, collapsible; Setup "Image questions" chip filters to image items.
- [ ] Fail → implement → pass → screenshot check (phone + iPad, light/dark) → commit `feat: image questions and case sets in the quiz`.

### Task 8: Station parsing and the matcher

**Files:** `src/osce/station.ts`, `src/osce/match.ts`, tests `tests/osce/station.test.ts`, `tests/osce/match.test.ts`, fixture `tests/fixtures/station-im.json` (chest pain, ≥ 12 items).
**Produces:** `parseStation(text, file): { station: Station | null; errors: string[] }` (validates enums, unique item ids, ≥ 1 critical item, revealable items have ≥ 1 trigger and a response); `normalize(text): string[]` (lower-case, strip punctuation, map synonyms, light stemming: strip trailing `ing|ed|s` for words > 4 chars); `SYNONYMS: Record<string,string>` (e.g. `hurt→pain, sakit→pain, asa→where, saan→where, kanus-a→when, kailan→when, ubo→cough, hilanat→fever, lagnat→fever, tambal→medicine, gamot→medicine, kaon→eat, kain→eat`); `matchItem(station, text, revealed: Set<string>, sections: Section[]): { item: StationItem | null; repeat: boolean }` — score each trigger where all its tokens ⊆ input tokens; choose highest token count; prefer unrevealed; ties → item order.
- [ ] Tests: `rejects bad station` (unknown ward; duplicate ids; no critical) ; `Where is the pain?` and `Asa ang sakit?` both match `location`; `kanus-a nagsugod?` matches onset; nonsense → null; asking onset twice → same item, `repeat: true`; PE request `I will palpate the abdomen` matches only `pe` items when sections=['pe'].
- [ ] Fail → implement → pass → commit `feat: station schema and matcher`.

### Task 9: OSCE engine and Practice with Claude prompt

**Files:** `src/osce/engine.ts`, `src/osce/claude.ts`, tests `tests/osce/engine.test.ts`, `tests/osce/claude.test.ts`; `src/domain/types.ts` adds `OsceEvent` to `Event`.
**Produces:** `startStation(station, now, mode:'app'|'self'): OsceState`; `ask(state, station, text, now): { state; reply: string; item?: StationItem }`; `remaining(state, station, now)`; `lockEncounter`; `selfTick(state, itemId, ticked)`; `finishStation(state, station, global: 1|2|3|4|5, nowIso, device): OsceEvent` with `items` map (`auto|self|missed`), `score` (0–1), `criticalMissed: string[]`, `secondsUsed`; `claudePrompt(station): string` (plain-text rules + `BEGIN STATION (base64)` block of the JSON; instructs: decode silently, play the patient strictly from items/responses in English with some Bisaya, never volunteer, say fallback otherwise, reveal PE/data findings when requested, on "end" grade against the checklist, list critical misses, give score %); `claudeScoreEvent(station, score, criticalMissed, nowIso, device): OsceEvent` (mode `claude`).
- [ ] Tests: asking matched questions auto-ticks; encounter locks at 0 s (further `ask` → reply "Time is up — finish your write-up."); `self` mode → every item self-checked; score and criticalMissed computed; prompt contains base64 that decodes to the station JSON and does not contain any item `response` in plain text.
- [ ] Fail → implement → pass → commit `feat: OSCE engine and Claude prompt`.

### Task 10: OSCE stats and goals

**Files:** `src/stats/osce.ts`, `src/stats/summary.ts`, `src/ui/Home.tsx` (goal picker gets "OSCE stations"), tests `tests/stats/osce.test.ts`, `tests/stats/summary.test.ts`.
**Produces:** `osceSummary(stations, events): Map<Ward, { done: number; total: number; avg: number; criticalMisses: number; weakest: string[] }>`; `redoList(stations, events, now): Station[]` (latest attempt per station < 0.7 or with critical miss, and ≥ 3 days old); Goal `{ kind: 'osce'; n: number }` kept when ≥ n osce events that day.
- [ ] Tests: averages use latest attempt per station; redo appears after 3 days, not before; osce goal kept/missed.
- [ ] Fail → implement → pass → commit `feat: OSCE progress and goals`.

### Task 11: OSCE screens

**Files:** `src/ui/OscePicker.tsx`, `src/ui/OsceStation.tsx` (brief → encounter → write-up → results), `src/ui/state.ts` (routes `osce`, `osce-station`; active station persisted like sessions), `src/app.tsx`, `src/styles.css`, tests `tests/ui/osce.test.tsx`.
- [ ] Tests (station fixture seeded): picker filters by ward; encounter: typing "Where is the pain?" shows the scripted reply and adds it to "Revealed"; nonsense shows fallback; write-up reveals model answer and self-ticks; results show score %, critical misses and records one `osce` event; "Self-check only" path; "Practice with Claude" copies text containing `BEGIN STATION`; "Record Claude score" records mode `claude`; a station in progress survives an app restart.
- [ ] Fail → implement → pass → screenshot check (phone/iPad, light/dark) → commit `feat: OSCE screens`.

### Task 12: Progress and Home integration

**Files:** `src/ui/Progress.tsx`, `src/ui/Home.tsx`, tests in `tests/ui/screens.test.tsx`.
- [ ] Tests: Progress shows an OSCE section per ward with done/total and average; redo list with "Redo" buttons; Home shows "Practice an OSCE station" and redo count.
- [ ] Fail → implement → pass → commit `feat: OSCE in progress and home`.

### Task 13: Starter stations and data docs

**Files (data repo):** `osce/{im,pedia,ob,surg,fcm,psych}/*.json` (12 stations: 2 per ward; across the set at least 4 history, 2 pe, 2 data, 2 management, 2 counseling; commonness mix with ≥ 2 rare), `README.md` (v1.1 + cases + credits + station formats). **App repo:** `scripts/validate-data.test.ts` run with `DATA_DIR=../exam-bank-data npx vitest run scripts` (parses every CSV, case, credit, station; fails on any error).
- [ ] Write stations (English with some Bisaya; triggers in English/Bisaya/Tagalog; `verified:false`; accurate, guideline-concordant content; PH context) → run validator → PASS with 0 errors → each station played once through the engine test harness (scripted asks hit ≥ 80% of revealable items with natural phrasing) → commit + push data repo.

### Task 14: Final review and deploy

- [ ] Whole-branch review by a fresh reviewer; fix Critical/Important with RED→GREEN tests.
- [ ] Merge to `main`, push app; confirm Pages deploy; verify in browser (phone viewport): OSCE station playable offline, image question placeholder note works with no images yet.
- [ ] Hand-off note: image collection (spec §5.3) happens in a new chat once Wikimedia domains are allowed.
