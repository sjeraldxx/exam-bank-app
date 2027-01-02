# Prescribe: choosing the right drug for the right patient — design

## Intent
A prescribing trainer for a future GP posted in a geographically isolated and disadvantaged area (GIDA) in the Philippines. The goal is real prescribing competence, not only pharmacology MCQs. Each case is built around what changes the choice of drug: age, weight, pregnancy and breastfeeding, kidney and liver disease, allergies, other drugs, the level of the facility, and what is actually in stock. Each drug links to a card covering its mechanism, indications, contraindications, side effects, boxed warning, pregnancy, kidney notes and forms.

## Goals
- Stepped cases. Pick the diagnosis or problem, pick the first-line drug, then write the dose, frequency and duration. Then one or two twists (for example "she is 10 weeks pregnant" or "out of stock") that ask you to choose again.
- After each step, the key explains why this drug and why not the others, and gives the first, second and third lines.
- Drug cards open from any case and can also be browsed and searched on their own.
- Cases you get wrong come back on the same spaced-review scheduler as course recall cards. A progress view shows accuracy by condition.
- Content comes from DOH programs (NTP TB, malaria, rabies, leprosy, IMCI, schistosomiasis), the Philippine National Formulary, PH society guidelines and WHO, and it is fact-checked.

## Non-goals
- Not a clinical decision tool for real patients.
- No dose calculator.
- No new repository. The content lives in a new `rx/` folder of the private data repo (exam-bank-data) and syncs the way lessons do.

## Anti-goals
- A typed dose that is right being marked wrong because of spelling or format.
- Doses or first-line choices that are outdated or not PH-appropriate.
- Cases that give the answer away in their wording.

## Approaches considered
1. **Answer type:**
   - (a) Options only: fast, PLE-like, no practice writing the prescription.
   - (b) Free-text prescription: realistic, but grading free text is fragile.
   - (c) **Chosen:** options for the drug, then a structured dose form (number and unit, a frequency list, duration in days) graded against an accepted range. It is realistic without the grading problems of free text.
2. **Storage:**
   - (a) A new repo: needs its own token and a second sync.
   - (b) **Chosen:** a folder in the data repo, reusing the course file store and sync.
3. **Scheduling:**
   - (a) A new scheduler.
   - (b) **Chosen:** reuse the course recall scheduler (FSRS) with item keys `rx/<caseId>`. The grade follows from the misses: none = good, one = hard, more = again.

## Decided
- There is a "Prescribe" card on Study and a Prescribe screen with the conditions, a Start button (due cases first, then new ones) and the drug list.
- A changed pick can be re-chosen until Check, matching the quiz behavior.
- Each case has a setting (BHS, RHU, district hospital) and a patient (age, sex, weight, flags).
- Dose answers are ranges that the case author computes from the patient's weight.

## Left to the builder
- The exact file formats, the Today list hookup (later), and the visual layout within existing styles.
