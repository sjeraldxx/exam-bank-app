# Improvement list, part 2 — design

This covers the rest of the improvement list approved on 2027-01-02. One item is already done: the Today list, exam coverage, My reports and Find in my notes were built earlier.

## Items and decisions

1. **Handouts to questions.** The note reader already copies a "make questions from these pages" prompt for Claude. The missing half is getting the questions back in.
   - Import gets a "Paste CSV" box, so a CSV reply from Claude can be pasted straight in.
   - The pasted text goes through the same checks and duplicate detection as a file.
2. **Backup and restore.** Settings already downloads the history (JSONL).
   - Add "Restore history from a backup": pick a .jsonl file, then merge its events by id. Duplicates are skipped, and restored events go to the outbox so they sync.
   - Show how many events were added.
3. **Teach it back.** After a question's answer is revealed, in the quiz and in the session summary, a "Teach it back" button opens a box to explain the idea in your own words.
   - Save records a `teachback` event `{qid, text}`.
   - "Check with Claude" copies a prompt with the question, the key and the explanation.
   - The Bank question view lists past teach-backs.
   - Progress counts them in the weekly report.
4. **Planner stage 3.**
   - **Weekly goals:** questions per week and study hours per week. Set on the Progress page, stored as a `goals` event so they sync.
   - **Weekly report:** a Progress card for the current Monday–Sunday week, with an option to view the previous week. It shows:
     - questions answered, accuracy and new questions;
     - study hours done versus planned, from planner blocks marked done or partial;
     - lessons finished and course recall cards;
     - Prescribe cases and teach-backs;
     - each against its goal.
   - **Phone calendar export:** a Calendar button downloads a .ics file of the next 28 days of planned blocks.
     - Sleep blocks and "free" blocks are left out.
     - Blocks with a reminder get a VALARM that many minutes before.
     - Blocks have stable UIDs. Re-importing on an iPhone does not update them, so the screen tells you to delete old events first.
5. **Year roadmap.** The Plan page gets a "Road to the PLE" section with dated milestones. Each has a title, a date and a focus line, and shows the days left.
   - Defaults are suggested (editable, not saved until confirmed):
     - the next exam date from the exam plan;
     - the start of 3rd year (surgery and clinical courses);
     - the start of clerkship (4th year);
     - the PLE.
   - Stored as a `roadmap` event.
   - Each milestone links to the matching study tool: courses, the mock board or Prescribe.
6. **Prescribe: "every 4 weeks" frequency.** This lets rheumatic fever prophylaxis be answered as a monthly dose.
7. **Content (after the app work):** more text case sets and further course units, delivered in batches with the same fact-checking.

## Constraints
- No new services and no cost; everything runs on GitHub and the PWA.
- All new events sync like the existing ones. Unknown event kinds from older app versions must be ignored safely.
