# Exam Bank — layout that fits any screen and rotation

Date: 2026-12-12 · Status: approved by owner in chat ("Proceed")

## Intent
The owner uses the app on a phone and an iPad and wants it to fill the screen in any orientation: when the device rotates, the layout adapts to use the space. Today the app works in landscape but keeps a narrow centered column (half of an iPad sideways is empty) and, on a phone held sideways, the top bar and bottom tabs take ~40% of the height; an image question's picture fills the view and pushes the question off-screen.

## Goals
- Use the available width and height in every orientation, on phone and iPad.
- Phone sideways: maximize vertical space for content.
- Questions with images/cases: image and question side by side when there's room.
- iPad: multi-column screens where it helps (Study, Progress, Bank, Settings).

## Non-goals / anti-goals
- No change to how anything works: quiz, scheduling, sync, data, OSCE logic untouched. Layout only (CSS + light wrapper markup).
- Rotating mid-question must keep the answer and place (no remount that loses state).
- Never let reading lines get too long (cap body text around 75 characters).
- Upright phone layout stays as it is now.

## Approaches
1. **Adaptive layout by screen shape (chosen):** media queries on width, height and orientation; side navigation rail for wide or short screens; two-pane layouts where useful. Fits existing Preact + single stylesheet.
2. Lock orientation to portrait — opposite of the request.
3. Just widen the max width — wastes the phone-landscape height problem and makes lines unreadably long.

## Design
**Breakpoints (CSS):**
- *Rail mode* — `(min-width: 900px)` or `(orientation: landscape) and (max-height: 520px)`: bottom tab bar becomes a left vertical rail (icons + small labels, ~80px; icons only when height < 420px), the top bar is hidden and its sync pill moves into the rail's foot; content area fills the rest. Safe-area insets on left/right respected.
- *Wide* — `(min-width: 900px)`: content max width grows to ~1100px; screens use two columns as below.
- *Landscape quiz* — `(orientation: landscape) and (min-width: 640px)`: quiz with an image or case shows two panes: left = case text + images (sticky, own scroll, image fits pane height), right = topic, stem, options, feedback, controls (own scroll). Without image/case: single column, max ~760px.

**Screens in wide mode:**
- Study: left column = greeting, quote, goal card, shortcuts; right column = week strip (+ resume cards).
- Progress: top = period controls + tiles + chart (left) beside weak spots + OSCE (right); coverage full width below.
- Bank: master–detail — list left (~40%), selected question right; on narrow screens unchanged (question replaces list).
- Settings: cards flow in two columns.
- New session / Welcome / OSCE picker / station: centered column, wider (~760px); OSCE picker list in two columns.

**Phone sideways (short height):** rail mode as above; hero/check-in compacted; shortcuts stay in a row; images capped to the available height (`max-height: calc(100dvh - …)`).

## Testing
- Existing test suite passes unchanged except where markup wrappers change selectors.
- New tests: Bank master–detail shows list and question together when wide (via a `useWide()` hook driven by `matchMedia`, mockable in jsdom); rotating (re-render with a different media match) keeps the current question and chosen answer.
- Screenshots at 390×844, 844×390, 820×1180, 1180×820, 360×640; check no clipping, tab/rail overlap or horizontal scroll; contrast script still 0 failures.

## Builder's calls
- Breakpoint values above; rail width; Bank master–detail only in wide mode.
- `useWide()` hook (matchMedia `(min-width: 900px)`) is the only JS needed; everything else is CSS.
