# Exam Bank — Design (Phase 2: Clinical formats · Phase 3: OSCE simulation)

Date: 2026-12-12 · Status: draft, awaiting approval · Builds on: `2026-12-12-exam-bank-design.md` (phase 1, live)

## 1. Intent

Prepare for clerkship (4th year) and the end-of-year OSCE the school has announced, while keeping the PLE bank growing. Goal is the same as phase 1: **competence and confidence**, not just recognition. Phase 2 adds what real clinical questions look like (images, unfolding cases). Phase 3 adds doing the encounter itself (history, PE, interpretation, management, counseling) on a timer, against a checklist.

Built in order: phase 2, then phase 3 (it reuses phase 2's images and multi-step cases).

## 2. Goals, non-goals, anti-goals

**Goals**
- Image questions (ECG, CXR, histology, gross path, clinical photos) from **open medical image collections** (Wikimedia Commons), shown offline, zoomable, with author/license credit.
- Case sets: one patient case, several questions in order, information unfolding.
- OSCE stations across wards, common → rare, in Philippine-school style: history, PE, data interpretation, management/P-drug, counseling; timed (default 8 min); checklist with critical items + global rating.
- **Everything inside the app, free, offline-capable.** The simulated patient is a scripted patient in the app (keyword/synonym matching). Optional **"Practice with Claude"** for a richer debrief in a Claude chat on the user's existing subscription.
- New formats feed the existing progress, weak-spot, and goal tracking.

**Non-goals**
- Paid API use of any kind.
- Voice/speech input (typing only).
- Grading free-text reasoning automatically beyond checklist matching (reasoning is self-checked against a model answer).

**Anti-goals**
- Images whose license is unclear, or whose content Claude hasn't actually looked at and confirmed matches the question.
- A patient that invents facts. The scripted patient answers only from the script.
- Breaking phase 1: existing CSVs, history and devices must keep working untouched.

## 3. Constraints

- Same platform as phase 1: GitHub Pages PWA, private data repo, fine-grained token, iPhone + iPad Safari, offline.
- Image download needs the user to allow `commons.wikimedia.org` and `upload.wikimedia.org` in Claude settings; takes effect in a **new chat**. App features and OSCE content are built first; image collection happens in that new chat.
- Budget: zero additional cost.
- PH OSCE practice (published accounts: UERM OB-Gyn VOSCE — 2 written case stations + history-taking and PE stations with scripted interns as patients; UERM pharmacology OSEP — P-drug choice for a paper case with rubric; stations typically 5–10 min).

## 4. Approaches considered

**Simulated patient**

| | Approach | Trade-off |
|---|---|---|
| **A ✔** | Scripted patient in app: typed questions matched by keywords/synonyms to script items; matched items auto-tick | Free, offline, in-app, partly self-grading. Can't improvise; odd phrasing may need rewording |
| B | On-device language model (~25–30 MB) | Better paraphrase matching, still free/offline; slower on older phones, storage, big build for modest gain |
| C ✔ (extra) | "Practice with Claude": station copied into a Claude chat | Most realistic + richest feedback, free on subscription; outside app, score entered back manually |
| ✗ | Claude via paid API inside the app | Rejected: costs money |

Chosen by the user: **A, with C as an optional extra.**

**Images:** user chose open collections (Wikimedia Commons) over own uploads or drawn images.

## 5. Phase 2 — Clinical formats

### 5.1 Data (in `exam-bank-data`)

```
media/<subject-lowercase>/<name>.jpg     # ≤ 1400 px long edge, JPEG q≈80, target ≤ 300 KB
media/credits.csv                         # one row per image file
cases/<subject-or-topic>.csv              # case texts for case sets
questions/*.csv                           # existing; two optional columns added
```

**Question CSV v1.1** — v1 plus one optional trailing column; files without it still parse:

```
id,subject,course,topic,bloom,stem,a,b,c,d,e,answer,explanation,why_wrong,hook,contrast,source,verified,shuffle,type,media,case
```

- `type`: `mcq` (default) | `image_mcq` | `case_q`.
- `media`: one or more paths under `media/`, separated by `|` (e.g. `media/im/stemi-inferior.jpg`). Shown above the stem.
- `case`: case id; rows with the same `case` form a case set, **delivered in file row order**.

**`cases/*.csv`:** `case,title,text,media` — `text` is the opening scenario shown pinned above every question in the set; later questions can add new information in their own stem ("Six hours later…").

**`media/credits.csv`:** `file,title,author,license,license_url,source_url,retrieved` — required for every image file; the app shows `title — author, license` under the image with a link.

### 5.2 App behavior
- **Media sync:** pull lists `media/` and downloads only files referenced by some question (or OSCE station) and not already cached at the same sha; stored as blobs in IndexedDB; served offline via object URLs. Files over 1 MB use the raw endpoint (already supported).
- **Image display:** image above stem; tap → full-screen viewer with pinch/zoom; credit line under the image.
- **Case sets:** if selection picks any question of a case, the whole set is included, contiguous and in order (counts toward the requested number; the set is never cut mid-way, so a session may run a few questions over). Case text pinned at top, collapsible. Each question is still a normal attempt (scheduling, stats unchanged).
- **Setup filter:** new chips "Image questions" / "Case sets" under *Question type*.
- **Missing image** (not yet downloaded / deleted): question shows "Image not available offline yet — sync once online" and is skipped by selection while offline.

### 5.3 Image sourcing (done by Claude in a new chat)
1. Search Commons by category/keyword per subject (ECG, CXR, CT, histology, gross pathology, dermatology, peripheral smear, microbiology).
2. Keep only clearly free licenses Commons reports (CC0, PD, CC BY, CC BY-SA); record exact license.
3. **Claude views every image** and confirms the finding before writing a question; discard ambiguous, low-quality, or mislabeled images.
4. Resize/compress, commit image + credits row + questions (`verified=N`).
Initial target: ~40 image questions across IM (ECG, CXR), Pathology (gross/histo), Pedia, OB-Gyn, Surgery, Micro, and 6 case sets (3–5 questions each).

## 6. Phase 3 — OSCE simulation

### 6.1 Station file (`osce/<ward>/<station-id>.json` in the data repo)

```json
{
  "id": "im-chest-pain-01",
  "ward": "IM",                      // IM | PEDIA | OB | SURG | FCM | PSYCH
  "type": "history",                 // history | pe | data | management | counseling
  "commonness": "common",            // common | uncommon | rare
  "title": "Chest pain in a 58-year-old man",
  "minutes": 8,
  "brief": "You are the clerk in the ER. Take a focused history from Mr. Santos, 58, who came in for chest pain.",
  "patient": { "name": "Mr. Ramon Santos", "age": 58, "sex": "M", "opening": "Doc, sakit kaayo akong dughan… it feels heavy.", "demeanor": "anxious, sweaty" },
  "items": [
    { "id": "onset", "section": "history", "label": "Asks about onset", "critical": true,
      "triggers": ["when start", "how long", "kanus-a", "kailan", "onset", "since when"],
      "response": "It started about two hours ago while I was carrying sacks of rice." }
  ],
  "fallback": "Sorry Doc, I don't understand — can you ask it another way?",
  "expected": { "assessment": ["Acute coronary syndrome — likely STEMI", "Aortic dissection", "Pulmonary embolism"],
                "plan": ["12-lead ECG within 10 minutes", "Aspirin 160–325 mg chewed", "Troponin", "Activate reperfusion"] },
  "teaching": "…",
  "media": ["media/im/stemi-inferior.jpg"],
  "sources": "…",
  "verified": false
}
```

- `section` values: `history | pe | data | assessment | plan | counseling | communication`.
- `history`/`pe`/`data` items are **revealable** (matched by triggers, reveal `response`, auto-tick).
- `assessment`/`plan`/`counseling`/`communication` items are **self-checked** after the candidate types their answer (they see the model answer then tick).
- **Patient language: English with some Bisaya** (owner's choice) — responses mostly English with natural Bisaya phrases; the candidate may ask in English, Bisaya or Tagalog.
- Triggers are short keyword phrases in English plus common Bisaya and Tagalog equivalents; a trigger matches when **all** its words appear in the question after normalization (lower-case, punctuation stripped, light stemming, synonym map: e.g. *pain/hurt/sakit*, *where/asa/saan*, *when/kanus-a/kailan*).

### 6.2 Flow
1. **Brief** screen (task, patient, timer length) → Start.
2. **Encounter** (chat-style): patient's opening line; candidate types; matcher returns the best-scoring unrevealed item's `response` (already-revealed → repeats it), else `fallback`. PE/data: typed requests ("I'll palpate the abdomen", "CBC please") match `pe`/`data` items; findings can include images. A side panel lists what's been revealed.
3. Timer counts down; at 0 the encounter locks (can still finish the write-up).
4. **Write-up:** type assessment (differentials) and plan/counseling → reveal model answer → self-tick those items.
5. **Results:** full checklist — auto-ticked (matched) + self-ticked; critical items missed highlighted; score = ticked / total (critical misses shown separately); self **global rating** 1–5; teaching points; "Practice with Claude".
6. Offline/online is irrelevant to this flow (it is all local). "Type-first then self-check" is the same flow when the candidate chooses to skip the encounter ("Self-check only" button) — every item becomes self-checked.

### 6.3 Practice with Claude (extra)
Button copies a prompt: role-play + grading instructions in plain text, station JSON **base64-encoded** (so the candidate doesn't read the script when pasting). Claude decodes silently, plays the patient strictly from the script, grades on "end" against the checklist, and gives a score. Back in the app, "Record Claude score" stores the % and critical misses (mode `claude`).

### 6.4 Data and tracking
- New event kind `osce`: `{ stationId, ward, type, mode: 'app'|'self'|'claude', items: { [itemId]: 'auto'|'self'|'missed' }, score, criticalMissed, global, secondsUsed }`.
- Progress gets an **OSCE** section: per ward — stations done/total, average score, critical-miss count, weakest stations; "Redo" list = stations scored < 70% or with a critical miss, due again after 3 days.
- Study home gets a "Practice an OSCE station" action; Setup-like picker: ward, type, commonness, random.
- Goals: a lock-in goal can be "N OSCE stations" (new goal kind `osce`).

### 6.5 Initial content (written by Claude, `verified=false`)
12 stations: 2 per ward (IM, PEDIA, OB, SURG, FCM, PSYCH), mixing types and commonness, each with 15–30 items, critical items marked, English/Bisaya/Tagalog triggers, CDO/PH-context patients. More generated later on request, like questions.

## 7. Phase 1 carry-overs included
- Pausing an exam question no longer resets its timer (store question start time in session).
- Review screen no longer navigates during render.
(Other deferred minors stay deferred.)

## 8. Decided with the owner
- Phase 2 then phase 3, now; PLE question generation later.
- Images from open medical collections (Wikimedia Commons).
- Simulated patient: in-app scripted (A) + "Practice with Claude" (C). No paid API.
- Everything in-app where possible.
- No school OSCE format yet → follow common PH practice.
- Patients speak English with some Bisaya; questions understood in English, Bisaya or Tagalog.

## 9. Claude's calls (check these)
Station JSON files (nested data doesn't fit CSV) under `osce/`; case texts in `cases/*.csv`; CSV v1.1 adds only a trailing `case` column; case sets never split; default 8-minute stations; score = ticked/total with critical misses shown separately; redo after 3 days if < 70% or critical miss; image limits (1400 px, ~300 KB); only CC0/PD/CC BY/CC BY-SA; initial content 40 image questions, 6 case sets, 12 OSCE stations; synonym list covers common Bisaya and Tagalog clinical words.

## 10. Left to the builder
Matcher scoring details and synonym list, UI layout of the encounter screen and image viewer, IndexedDB media store schema, exact prompt wording for Practice with Claude.
