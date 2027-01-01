# Anatomy-for-surgery course — design

## Intent and why

The owner rates her anatomy confidence 1 out of 5. Working straight from the textbooks overwhelms her: they present everything at once, at equal weight. Surgery starts in third year and builds directly on anatomy, so she wants to fix the foundation now.

She wants more than one way into each structure: images, diagrams and other approaches, so a structure sticks through whichever route works for her. The app's current material (about 500 MCQs per subject) only trains **recognition**. Memorizing anatomy is **recall**: producing branches, boundaries and contents from memory.

Success means she can learn a region in small sittings, trust that what she learned is what matters, and later produce it from memory. Reviews bring it back before it fades.

## Goals

- A **guided, high-yield course** written for her (approach 1). It decides what matters and says plainly what it leaves out.
- **Surgery-first order:** the anatomy third-year surgery leans on hardest comes first.
- **Short lessons** of about 10–15 minutes, each on one structure group.
- **Several routes into every lesson:**
  - a labeled diagram with a hide-the-labels mode;
  - a build-it-up sequence;
  - a comparison table;
  - a mnemonic;
  - a "why a surgeon cares" line.
- After each region, a **surgery memory lesson** on the lists surgeons expect: classifications, triangles, nerves at risk, named signs.
- **Recall items** at the end of every lesson, rescheduled with the same FSRS spaced repetition the question bank uses.
- **Offline use and sync** on iPad and phone, in light and dark mode.

## Non-goals

- No 3D models and no photos or cadaver images.
- No turning her own notes into lessons. That was approach 2, set aside for now.
- Not a full replacement for the textbooks. It's the backbone she studies first.

## Anti-goals (a failure even if it works)

- **Lessons that overwhelm:** more than about 15 minutes, or a diagram with more than about 12 labeled parts. Split them instead.
- **Any wrong label or fact.** A confidence-building course that teaches an error is worse than none. Every lesson lists its references and is checked before it ships.
- **Copies of textbook figures.** Diagrams are original simplified schematics.

## Constraints

- Lessons live in the private data repo (`exam-bank-data`) and sync like questions. The app repo is public.
- Works offline: synced lessons and diagrams are stored on the device.
- Follows the app's existing look: tokens, cards, dark mode and 44 px touch targets.
- Diagrams are accessible: every part has a text name, and hide/reveal works with buttons, not just taps on the drawing.

## Approaches considered

1. **Lessons as data files in the data repo, with a lesson player in the app.** Chosen. New lessons arrive on sync with no app update, and the content stays private.
2. **Lessons built into the app code.** Slightly quicker to start, but every lesson needs a deploy and the content would be public. Rejected.
3. **Photos or textbook images with labels drawn on top.** More realistic, but free surgical-anatomy images are scarce and photos are the overload she's escaping. Rejected.

She picked approach 1 for content (the guided course), surgery-first order, and the surgery memory lessons.

## The design

### Content format (data repo)

```
course/
  lessons/<lesson-id>.json
  diagrams/<diagram-id>.svg
```

A **lesson** has:

- `id`, `unit` (e.g. "Inguinal region"), `order`, `title`
- `kind`: `anatomy` or `surgery`
- `minutes`, `goal` (one line: what you'll be able to do)
- `leaveOut` (one line: what this lesson deliberately skips)
- `steps` and `items`
- `sources`: references checked, e.g. Moore's *Clinically Oriented Anatomy*, Snell, Sabiston or Schwartz
- `verified`: true once checked

**Steps** run in order. Each is one of:

- `diagram`: a diagram id plus a short caption. The player offers Study (all labels shown) and Hide labels (tap a part or its button to reveal).
- `build`: a diagram id plus an ordered list of part groups. The player reveals one group at a time with a one-line note each, e.g. roots → trunks → divisions → cords → branches.
- `table`: column headings and rows. Any cell can be marked for self-test, so it shows as a blank to reveal.
- `mnemonic`: the mnemonic, what each letter stands for, and an optional tip on how to picture it.
- `surgeon`: one or two lines of clinical or surgical relevance.
- `note`: a short paragraph of plain explanation, used sparingly.

A **diagram** is an SVG in which:

- each structure has `data-part="<partId>"`;
- each label has `data-label="<partId>"`;
- build groups are `data-group="<n>"`.

The lesson lists each diagram's parts as `{id, name, aliases[]}`.

**Recall items** (3–8 per lesson) come in four kinds:

- `label`: a diagram with one part highlighted. "What is this?"
- `blank`: a sentence with one gap. "The ___ nerve passes through the superficial inguinal ring."
- `order`: put 3–7 items in order, e.g. the layers of the abdominal wall from skin inward.
- `cell`: fill one cell of the lesson's table.

Each item has `answer` and `aliases`.

### The player (app)

- **Course screen:** opened from a new shortcut card on the Study page ("Anatomy course"). It is not a new tab.
  - Units in order, each with its lessons and done / not started status.
  - A **Next lesson** button.
  - **Course reviews due**, with a count.
- **Lesson screen:**
  - One step at a time, with Back and Next.
  - A progress dots row.
  - An exit that remembers which step you were on.
- **End of lesson:** the recall items run once right away. After each item:
  1. **Show answer.** Typing is optional; if you typed, the app shows whether it matched, ignoring case and small typos and accepting the aliases.
  2. You grade yourself **Forgot / Hard / Got it**.
- **Reviews:** due items come back later, mixed across lessons, in the same format.
- **Diagrams** scale to the screen, use the app's colors in both light and dark mode, and can be pinch-zoomed.

### Scheduling and sync (app)

- **New event kinds,** which pass through the existing history sync untouched:
  - `lessonstep {lessonId, step}` records where you are;
  - `lessondone {lessonId}` records a finished lesson;
  - `recall {itemId, rating: 'again' | 'hard' | 'good'}` records each self-grade.
- **Recall schedule:** built with the same FSRS settings as questions, but in a separate map. Course items never mix into question sessions.
- **Study page:** shows course reviews due on the new shortcut card.
- **Calendar:** study blocks for ANAT or SURG get a "Course review" button once reviews are due. This is a small addition to the existing block details.
- **Storage:** lessons and diagrams are stored in IndexedDB, in a new `course` store, at the next DB version, and pulled during sync like cases and stations.

### Validation (data repo)

A test in the data repo checks that:

- every lesson parses;
- every step's diagram exists;
- every diagram part in a lesson has a matching `data-part` in its SVG, and the reverse;
- build groups cover the listed parts;
- every recall item has an answer;
- no diagram has more than 12 labeled parts;
- `minutes` is 15 or less.

### First lessons (surgery-first)

| # | Unit | Lesson | Kind |
|---|------|--------|------|
| 1 | Anterior abdominal wall and inguinal region | Layers of the anterior abdominal wall | anatomy |
| 2 | Anterior abdominal wall and inguinal region | The inguinal canal: walls, rings, contents | anatomy |
| 3 | Anterior abdominal wall and inguinal region | Hesselbach's triangle and the femoral canal | anatomy |
| 4 | Anterior abdominal wall and inguinal region | Surgery memory: hernias (direct, indirect, femoral; named repairs; nerves at risk) | surgery |
| 5 | Peritoneum and abdominal viscera | Peritoneal cavity, lesser sac, epiploic foramen | anatomy |
| 6 | Peritoneum and abdominal viscera | Abdominal aorta branches; foregut, midgut, hindgut supply | anatomy |
| 7 | Peritoneum and abdominal viscera | Portal venous system and portocaval anastomoses | anatomy |
| 8 | Peritoneum and abdominal viscera | Biliary tree and the hepatocystic (Calot's) triangle | anatomy |
| 9 | Peritoneum and abdominal viscera | Surgery memory: gallbladder and biliary surgery (critical view of safety, named signs and triads) | surgery |
| 10 | Neck | Triangles of the neck | anatomy |

The units after that, in order:

- the rest of the neck (thyroid and parathyroids with the recurrent and superior laryngeal nerves; surgery memory on thyroid surgery complications);
- breast and axilla;
- upper limb (brachial plexus first);
- lower limb;
- thorax;
- pelvis and perineum;
- head;
- neuroanatomy, histology and embryology last.

### Build stages

1. **Stage 1:**
   - the format, validation test and lesson player;
   - recall self-grading with FSRS and the Study card;
   - lessons 1–4.
2. **Stage 2:** lessons 5–10, and the Calendar link.
3. **Later:** the remaining units, a few lessons at a time.

## Left to the builder

- Exact SVG drawing style within the app's palette.
- The typo tolerance for typed answers (suggested: edit distance 1 for answers of 6 characters or fewer, 2 for longer ones).
- How the Course screen looks on the iPad's wide layout.
- The wording of notes and captions, as long as each stays short.
