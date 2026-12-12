# Exam Bank — UI redesign and personal touches

Date: 2026-12-12 · Status: draft for owner approval

## 1. Intent

The app works but looks plain and makes the main action hard to find. The owner (a second-year med student in Cagayan de Oro who uses it daily on phone and iPad) wants it to **look professional but stay simple to navigate**, and to **feel made for them**: greeted by name, cheered on, and shown encouraging quotes at different times of day.

Success: opening the app shows who it's for and what to do next; reaching the next question takes one tap; Progress is readable in a glance; the app feels warm, not generic.

## 2. Goals, non-goals, anti-goals

**Goals**
- One obvious primary action on the Study screen.
- A consistent visual system: one sans-serif font, clear type hierarchy, line icons, refined cards and buttons, automatic dark mode.
- Shorter, scannable Progress screen.
- A New session screen that fits on one screen with Start always reachable.
- Personal touches: name greeting, time-of-day greeting, rotating quote, cheers at real milestones.

**Non-goals**
- No change to quiz logic, scheduling (FSRS), sync, CSV formats, OSCE scoring, or stored data.
- No push notifications (needs a server; out of scope).
- No new study features beyond what's listed.

**Anti-goals (failure even if it works)**
- Cheering that feels fake, constant or guilt-tripping (e.g., shaming missed days).
- More taps to start studying than today.
- Animations or decoration that slow the app on an older phone or distract during a question.
- Anything that breaks offline use.

## 3. Constraints

- Preact + Vite PWA on GitHub Pages; single `src/styles.css`; works offline.
- Phone (≈390 px) first; iPad (≈820–1024 px) gets a centered, wider column.
- Accessibility: text contrast ≥ 4.5:1 in both themes, tap targets ≥ 44 px, visible focus, respects `prefers-reduced-motion`.
- No new runtime dependencies for UI (icons are inline SVG; no icon font, no animation library).
- Existing tests must keep passing; UI tests are updated where text or structure changes.

## 4. Approaches considered

1. **Restyle in place (chosen).** Keep the screen structure and routes, rework CSS into design tokens, recompose Study / Progress / New session / tabs, add a small personalization module. Lowest risk; keeps all behavior and tests.
2. **Adopt a UI component library** (e.g., a Material/Ionic kit). Faster "polished" look, but heavy for a small PWA, generic-looking, and fights the existing Preact components.
3. **Full rewrite of the UI layer.** Most freedom, but repeats working logic and risks regressions in quiz/OSCE flows the owner relies on.

Owner approved approach 1 (the proposed design) and added the personal touches.

## 5. Visual system (builder's call within these rules)

- **Color:** keep the current deep green as the brand/primary; neutral warm-gray surfaces; semantic colors for correct (green), wrong (red), warning/unchecked (amber). Defined as CSS custom properties with a `prefers-color-scheme: dark` set.
- **Type:** one sans-serif system stack (`system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`), including question stems (drop the serif). Scale: page title, section title, body, caption; tabular numbers for stats.
- **Icons:** a small set of inline SVG line icons (≈20): tabs, shortcuts, sync, check, flame (streak), back, chevron, etc.
- **Surfaces:** cards with soft shadow or subtle border, 16 px radius, consistent 16/24 px spacing.
- **Motion:** short (≤200 ms) fades/slides; goal-reached celebration is a brief, light animation; all motion off under reduced-motion.
- **Empty states:** friendly copy with an icon ("All caught up ✓"), never greyed-out cards that look broken.

## 6. Screens

### 6.1 Tabs
Bottom tab bar with icon + label: **Study · Progress · Bank · Settings**. "Add" (import) moves into **Bank**. Tab bar respects the iOS safe area and never covers content (content gets bottom padding equal to the bar). Hidden during an active question, as today.

### 6.2 Study (home)
```
Good evening, <Name>                 ⟳ synced
"<quote of the moment>"  — source

┌──────────────────────────────────────┐
│  ◔ 17 / 40 today          Lock-in    │
│  12 due · 3 weak topics              │
│  [        Continue studying       ]  │
└──────────────────────────────────────┘
[ Weak spots ] [ OSCE ] [ Custom session ]

This week  ▁▃▅▂▇   76% accuracy   🔥 4-day streak
```
- **Hero card:** today's goal as a progress ring (or "Light day" with today's count), short status line, one **Continue studying** button.
- **Continue** starts a session with the user's default size (current default 20): due reviews first, then weak-spot questions, then new/unseen, topping up in that order. If an unfinished fixed set exists, the button reads **Resume set (7/20)** and resumes it.
- **Shortcuts row:** Weak spots, OSCE, Custom session (opens New session). A shortcut with nothing available shows a calm hint instead of disabling.
- The daily check-in (Lock in / Light day) keeps its current behavior; it is restyled and appears inside the hero card when not yet done today.
- **Mini week strip:** last 7 days' answered counts, accuracy, streak. Tapping opens Progress.

### 6.3 New session (Custom)
Single screen: compact segmented choice for *what* (Due, Weak, Random, Topics, Unchecked), number stepper, Fixed set toggle, Mode (Tutor/Exam) segmented control. **Start** is a sticky bottom button showing the count ("Start 20 questions"). Topic picking opens as a sheet/list with subjects collapsed.

### 6.4 Quiz and review
Behavior unchanged. Visual polish only: sans-serif stem, clearer option states (selected / correct / wrong with icons, not color alone), confidence buttons as a segmented control, image questions keep tap-to-zoom and credit line. Session end screen becomes a summary card with score, time, and a cheer (§7.3).

### 6.5 Progress
- **Top summary:** period switch (Week/Month/Year), 4 stat tiles (answered, accuracy, goals kept, streak), chart of daily answered vs goal.
- **Weak spots:** top 5 with a "Practice" button each.
- **OSCE:** per-ward scores as compact rows.
- **Coverage:** collapsible subject rows, each with a stacked mastery bar (mastered / in progress / weak / not started) and counts; expanding shows its topics as a simple list. Collapsed by default, so the page is about 2–3 phone screens.

### 6.6 Bank (new tab)
- Header with bank stats (questions by type, images, OSCE stations, last sync).
- **Add questions** (the current Import screen, restyled).
- **Browse:** searchable list of questions by subject/topic, tap to view a question with its answer and explanation, verify/flag from there (uses existing verify/flag events).

### 6.7 Settings
Grouped sections: **You** (name), **Sync** (token, repo, sync now, last sync), **Study** (exam seconds per question, default session size), **About**. Same fields as today plus name and default session size.

### 6.8 Welcome (first run on a device)
If no name is known: "Welcome! What should I call you?" (name field, can skip) → then the existing token setup if missing.

## 7. Personal touches

### 7.1 Name
- Asked once on the welcome screen; editable in Settings → You.
- Stored as a synced `profile` event in the existing event log (latest wins), so phone and iPad both know it after one entry. Absent name → greetings without a name.

### 7.2 Greeting and quote of the moment
- **Greeting by local time:** morning (5–11), afternoon (12–17), evening (18–21), late night (22–4). Mostly English with an occasional Bisaya variant (e.g., "Maayong buntag, <Name>!").
- **Quote:** one line under the greeting, picked from a built-in list. It changes per time slot: pick is random but stable within the slot (seeded by date + slot), so it doesn't flicker on every open but feels different each time of day. Tap the quote to see another.
- **Late-night slot** favors gentle lines about rest ("Sleep is when memory sets — a short session, then rest.").
- **Quote list (≈80 entries)** in `src/personal/quotes.ts`: original encouragement lines written for this app (med-school and PLE themed, some in Bisaya), plus short public-domain quotes from historical figures (e.g., William Osler, Hippocrates, Florence Nightingale). No copyrighted quotes. Each entry: text, optional author, tags (`morning`, `late`, `general`, `after-miss`).

### 7.3 Cheers
Short messages at real moments only, shown as a toast or on the session summary:
- **Session end:** message matched to performance (≥85%: celebrate; 60–84%: steady progress; <60%: encourage, point to the explanations/weak spots). Never negative.
- **Goal reached:** brief celebration animation in the hero card + message, once per day.
- **Streak milestones:** 3, 7, 14, 30, 60, 100 days.
- **First session of the day** and **comeback after 2+ days away** ("Welcome back, <Name> — let's pick up where you left off."), no guilt.
- **Personal bests:** most questions in a day, best weekly accuracy.
- Frequency cap: at most one cheer toast per session start/end; no cheers mid-question.

## 8. Data and behavior changes
- New event kind `profile` `{ name }` in the synced log; reducer keeps the latest. Old devices ignore unknown events (confirm the reducer already does; if not, guard it).
- New local setting `defaultSessionSize` (default 20).
- "Continue studying" composes from existing selectors (due, weak, unseen); no change to scheduling.
- Streak = consecutive local days with ≥1 answered question (light days count).

## 9. Testing
- Unit tests: greeting slot by hour; quote pick stable within a slot and different across slots; cheer selection rules (score bands, milestones, comeback, cap); Continue composition order and resume; profile event reducer; streak calc.
- Updated UI tests for changed text/structure.
- Visual check: screenshots at 390 px and 820 px, light and dark, for Study, New session, Quiz (answered), Progress, Bank, Settings, Welcome.

## 10. Owner decisions recorded
- Approved the proposed redesign (Study hero + Continue, icon tabs with Bank, condensed Progress, one-screen New session, one sans-serif font, line icons, dark mode, behavior unchanged).
- Wants personalization: name greeting, cheering, quotes that vary by time of day.

## 11. Builder's calls (owner may override)
- In-app quotes only (no push); quote stable per time slot, tap for another.
- Name synced via the event log rather than per-device setting.
- Cheer thresholds (85% / 60%) and streak milestones above.
- Continue order: due → weak → new; default 20 questions.
- Mostly English copy with occasional Bisaya lines.
- Bank tab with browse/verify added (replaces Add tab).
