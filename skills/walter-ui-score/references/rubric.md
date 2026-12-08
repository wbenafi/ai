# Scoring rubric

## Contents
1. Severity scale (for findings)
2. Score bands (1–10)
3. Per-principle checks and anchors (P1–P5)

## 1. Severity scale

Rate each finding by its impact on real users doing real tasks. Consider how often it happens, how bad it is when it does, and whether users can work around it.

| Severity | Label | Meaning |
|---|---|---|
| 4 | Critical | Blocks or derails a core task. Or it causes data loss or an unintended irreversible action, or locks a group of users out (for example, a core action that can't be done by keyboard). |
| 3 | Major | Significant friction, confusion, or error-proneness in a core task. Many users would fail, hesitate, or need several attempts. |
| 2 | Minor | Slows or confuses users, but they recover on their own. Also: a major-level problem that only affects a rare or secondary path. |
| 1 | Cosmetic | Noticeable polish issue with little effect on completing tasks. |

## 2. Score bands

The worst confirmed finding for a principle sets the ceiling. The count and spread of findings, plus the strengths, set the position within the band.

| Score | Band | Typical evidence |
|---|---|---|
| 9–10 | Excellent | No findings above cosmetic. Clear positive evidence across that principle's checks. 10 is reserved for exemplary work. |
| 7–8 | Good | Minor findings only. Core tasks are smooth, with a few rough edges. |
| 5–6 | Fair | At least one major finding, or many minor ones that add up across tasks. |
| 3–4 | Poor | At least one critical finding, or several major ones across core tasks. |
| 1–2 | Failing | Several critical findings. Core tasks can't be completed, or the principle is broadly ignored. |

Ceilings: any critical finding caps the principle at **4**, and any major finding caps it at **6**. Note any exception in the rationale; for example, a critical problem confined to a very rare path may be scored as major.

## 3. Per-principle checks and anchors

These are the checks to run, and what the top and bottom of the scale look like for each principle. The checks are not a mandatory checklist for every app; apply the ones relevant to the product and its tasks.

### P1 — Task efficiency

Checks:
- Task completion: could each core task be completed? Record completed, completed with difficulty, or failed.
- Path length: the steps taken by a first-time path vs. the shortest path, and the reasons for any gap (wrong turns, unclear entry points).
- Effort: fields typed, decisions made, page changes, waits, and long scrolls needed.
- Dead ends: screens with no clear next step, or that send the user back.
- Defaults and memory: prefilled known data, sensible defaults, remembered choices, no re-entering data.
- Accelerators for repeat use: search, shortcuts, bulk actions, recent items (where they fit the product).

Anchors:
- **9–10:** every core task completes on the first try, along a path close to the shortest; there's minimal typing, and smart defaults.
- **5–6:** tasks complete, but with detours, unnecessary steps, or repeated data entry in at least one core task.
- **1–2:** one or more core tasks can't be completed, or need workarounds.

### P2 — Clarity and learnability

Checks:
- Labels: in the user's language; buttons and links predict where they lead.
- Signifiers: clickable things look clickable; nothing important is hover-only or gesture-only.
- Icons: anything that isn't universal has a text label (tooltips alone don't count).
- Recognition over recall: options and current values are visible; there are suggestions and recent items.
- Show/hide balance: frequent actions are visible; advanced options are one level away with an obvious way in; risky actions are explicit.
- Over-explaining: instruction paragraphs, helper text on obvious fields, redundant subtitles, competing banners, coach marks or tutorials before any value.
- Empty states: explain what goes there and offer the action that fills it.
- First-use test: at each hesitation point you logged in the walkthrough, was the cause a label, a missing signifier, or hidden information?

Anchors:
- **9–10:** a first-time user can predict every control's result; text is minimal but sufficient; empty states onboard the user.
- **5–6:** some jargon, ambiguous labels, or hidden actions cause hesitation in core tasks, or screens are cluttered with explanation.
- **1–2:** users can't tell what things are or what to do next without outside help.

### P3 — Feedback, control and error recovery

Checks:
- Every action responds: within about 1 s, a loading indicator; past about 10 s, progress and a way to cancel.
- Completion is confirmed where it isn't visible on its own.
- System status: saved or unsaved, sync, active filters, step N of M, where relevant.
- Error prevention: constraints, appropriate input types, disabled states that give a reason, inline validation.
- Error messages: say what happened and how to resolve it, appear next to the problem, and keep the user's input.
- Recovery: undo for reversible actions; specific confirmation for destructive ones (names the consequence, uses a specific action label).
- Control: cancel, back, close, and Esc work; no traps in modals or flows.
- Stability: no layout shifts that cause mis-clicks; no silent failures or endless spinners.

Anchors:
- **9–10:** every action gives clear feedback; errors are prevented or easy to recover from; undo is available; users never feel lost or trapped.
- **5–6:** some actions are silent, errors are generic, or forms lose input; recovery is possible but painful.
- **1–2:** failures are silent or input is lost; destructive actions are unguarded; users get trapped.

### P4 — Visual hierarchy and consistency

Checks:
- One dominant primary action per screen; secondary and tertiary actions are visually quieter.
- Importance shown through size, weight, color, and position; not everything is emphasized.
- Type and spacing scales: a small, consistent set of sizes; grouping done with space; readable line length.
- Clutter: elements that don't serve the screen's task.
- Component consistency: the same component looks and behaves the same across screens (buttons, inputs, dialogs, cards, headers).
- Terminology consistency: one word per concept across the app.
- Placement consistency: the same kind of action is in the same place.
- Platform conventions are followed for navigation, controls, and gestures.

Anchors:
- **9–10:** the main point of each screen is obvious at a glance; the visuals are calm and systematic; components and terms are consistent everywhere.
- **5–6:** competing emphasis on some screens, one-off styles, or inconsistent terms or placement across screens.
- **1–2:** no clear focal point; the visuals are chaotic; the same things look and behave differently throughout.

### P5 — Accessibility (WCAG 2.2 AA as the reference)

Checks:
- Keyboard: every core task can be done by keyboard; logical tab order; visible focus; no traps; Esc closes overlays.
- Contrast: at least 4.5:1 for body text; at least 3:1 for large text, icons, focus indicators, and control borders. Record the measured values.
- Semantics: real buttons and links, headings, landmarks; inputs have visible labels; icon-only controls have accessible names.
- Images: alt text for meaningful images, empty alt for decorative ones.
- Color is never the only signal.
- Target size: at least 24×24 CSS px (ideally 44×44 on touch screens), with spacing.
- Zoom and reflow: 200% zoom or text resize without loss of content or horizontal scrolling.
- Motion: respects reduced motion; nothing auto-advances or times out without user control.
- Dynamic updates are announced (live regions for toasts, validation, results).
- Automated scan results (for example, axe-core), confirmed manually.

Anchors:
- **9–10:** core tasks are fully operable by keyboard with visible focus; contrast passes everywhere; semantics are clean; the scan has no serious violations.
- **5–6:** core tasks are mostly accessible, with gaps (some unlabeled controls, contrast failures on secondary elements, weak focus styles).
- **1–2:** core tasks can't be done by keyboard or screen reader; there are widespread contrast and labeling failures.
