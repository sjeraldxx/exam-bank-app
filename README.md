# Exam Bank

Personal PLE question bank for iPhone and iPad. Works offline, schedules reviews with spaced repetition (FSRS), tracks daily goals, coverage and weak spots.

**Open:** https://sjeraldxx.github.io/exam-bank-app/ — then Share → *Add to Home Screen*.

- Questions and study history live in the private repo `sjeraldxx/exam-bank-data` (CSV + JSONL), synced with a fine-grained GitHub token entered once per device in Settings.
- Question format: see the data repo's README (Exam Bank CSV v1).
- Design and plan: `docs/superpowers/`.

Development: `npm ci`, `npm test`, `npm run dev`. Pushing to `main` runs tests and deploys to GitHub Pages.
