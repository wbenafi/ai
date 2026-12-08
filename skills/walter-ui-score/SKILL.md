---
name: walter-ui-score
description: Score a real application's UI, UX, and usability from 1 to 10 on each of Walter's five principles (P1 task efficiency, P2 clarity and learnability, P3 feedback, control and error recovery, P4 visual hierarchy and consistency, P5 accessibility) plus a weighted overall score. The agent walks through the running app with browser or device automation, performs the core tasks, captures screenshots or recordings, and backs every score with evidence. Use this skill whenever the user asks to score, rate, grade, audit, evaluate, benchmark, or assess the UI, UX, usability, or design quality of an app, site, screen, or flow — or asks "how good is this UI?" — even if they don't say "score".
---

# Walter UI Score

Produce an evidence-backed scorecard for a real, running interface. Every score must be traceable to things you saw while using the app: a screenshot, a recording, a measured value, or an observed behavior. The point is a score the team can trust and argue with using facts, so evidence matters more than volume.

The definitions of the five principles live in the `walter-ui-principles` skill. Load it first, or read `../walter-ui-principles/SKILL.md`. This skill does not redefine them; it explains how to measure them. Read `references/rubric.md` before scoring, and `references/report-schema.md` before building the report.

## 1. Set up the review

Collect, inferring where you can and asking only when blocked:
- **Target:** a URL, or how to run the app locally. Get the credentials or test account if a login is needed.
- **Scope:** which screens, flows, or the whole app.
- **Users and context:** who uses it, on which device, and in what situation. Infer this from the product if the user doesn't say.
- **Core tasks:** 3–5 goals a real user comes to do, written as "<user> wants to <goal>". If the user doesn't provide them, infer them from the product's navigation, landing page, and purpose. These tasks drive the whole review.
- **Viewports:** the ones the product targets. If unknown, use a desktop width (about 1440 px) and a mobile width (about 390 px).
- **Weights:** use the defaults below unless the user gives others.

| Principle | Default weight |
|---|---|
| P1 Task efficiency | 25% |
| P2 Clarity and learnability | 25% |
| P3 Feedback, control and error recovery | 15% |
| P4 Visual hierarchy and consistency | 25% |
| P5 Accessibility | 10% |

**Acting safely in a real app.** Prefer local, staging, or test environments. In production or with real accounts, don't make payments, send messages or invites to real people, delete real data, or change account settings without the user's explicit go-ahead. When a task would do one of these, go up to the final confirmation step, capture it, and stop. Note in the report that the last step wasn't completed.

## 2. Walk through the app

Use whatever tool can drive the real interface and capture it: Playwright, a browser-automation MCP, a preview or device tool, or a native simulator. Use a screen recording when a moment depends on motion or timing (loading, transitions, toasts that disappear, layout shifts). Code reading can explain what you saw, but it isn't evidence of the experience on its own.

For each core task:
1. **Start where a real user would start** (home, dashboard, deep link), not at the destination URL.
2. **Do the task the way a first-time user would.** Follow labels and visible cues, not your knowledge of the code. Note every hesitation point: places where the next step wasn't obvious, wrong turns, and backtracking.
3. **Log the path as you go:** each step, click, field typed, page change, wait, and scroll needed to reach the goal. Note the shortest path you discover afterwards for comparison.
4. **Capture evidence at every meaningful moment:** each new screen, each state change, and anything you'll cite. Save screenshots with ordered, descriptive names such as `screenshots/t2-03-checkout-validation-error.png`.
5. **Exercise the states beyond the happy path:**
   - empty states (a new account or a cleared list)
   - loading (throttle the network if the tool allows)
   - validation errors (submit empty or invalid input)
   - server or network errors, where you can trigger them safely
   - success confirmations
   - undo, cancel, and back
   - a destructive action's confirmation

Then do the cross-cutting checks that aren't tied to one task:
- **Keyboard:** go through the core tasks with Tab, Shift+Tab, Enter, Space, and Esc only.
- **Accessibility scan:** run an automated scan if you can execute scripts in the page (for example, inject axe-core). Treat its results as leads to confirm, not as the whole P5 score; automated tools catch only part of the issues.
- **Contrast:** measure contrast for the main text, buttons, and form controls, using computed colors where possible.
- **Zoom and resizing:** check 200% zoom or text resize, and the other viewport.
- **Consistency:** compare the same components (buttons, headers, dialogs, form fields, wording) across the screens you visited.

## 3. Record findings and strengths

Write down what you observed, not what you suspect. Studies of AI-driven heuristic evaluation show high false-positive rates when judging from static screenshots, and the most-missed problems are about flow, control, and efficiency. Those only show up by actually using the app. Before recording a finding, verify it by interacting (hover it, click it, tab to it, resize, retry). If you can't verify something, either leave it out or record it with confidence `inferred` and say why.

Each **finding** has:
- an ID (F1, F2…)
- the principle it affects (one primary principle, the one it hurts most)
- a severity from 1 to 4 (see `references/rubric.md`)
- the task and screen where it happened
- what you observed, in one or two factual sentences
- the evidence: a screenshot or recording path, a measured value, or a step count
- the confidence: `observed` or `inferred`

Each **strength** has an ID (S1, S2…), the principle, what works, and the evidence. Strengths matter: they are the evidence that justifies a high score, and they show the team what's working.

## 4. Score

Score each principle from 1 to 10 using the bands in `references/rubric.md`.
- The worst confirmed finding sets the ceiling.
- The number of findings, how many tasks they affect, and the strengths decide where in the band the score falls.

Write a 2–4 sentence rationale for each score that cites finding and strength IDs, so anyone can trace the number back to the evidence.

Calibration matters more than generosity:
- Most competent production apps land between 5 and 8 on most principles.
- A 9–10 needs positive evidence across that principle's checks, not just an absence of findings.
- If you couldn't check part of a principle (for example, no keyboard access in the tool, or a login wall), mark its coverage `partial`, name what's missing, and don't score above what your evidence supports.

**Overall usability score** = the weighted sum of the five scores, rounded to one decimal. Show the calculation.

## 5. Build the HTML reports

The report folder is `ui-score/<YYYY-MM-DD>-<app-or-flow>/` in the current project, unless the user wants it elsewhere. Screenshots and recordings go in its `screenshots/` folder.

1. Write `report.json` in the report folder, following `references/report-schema.md`.
2. Run `python3 scripts/build_report.py <report-folder>` (the path is relative to this skill's folder). It writes two reports from the same data:
   - **`report.html`**: self-contained, with every screenshot embedded and its own light/dark theme. It opens offline in any browser and can be shared as a single file.
   - **`report.t3.html`**: for inline display in T3 Code. It uses T3's theme, has no page chrome, and references images by absolute path.
3. Read the script's warnings. Resolve each one, or justify the exception in the score rationale, then rebuild.
4. **If you're running in T3 Code** (the `html_preview` and `html_render` tools are available), show the report inline:
   1. Pass the contents of `report.t3.html` to `html_preview` to check it.
   2. Pass the same contents to `html_render`, with the title "UI Score: <app>" and the `contentHeight` from the preview as the height (2000 at most).
   3. Since the page is already on screen, keep the chat reply short: the overall score, the absolute path to `report.html`, and anything the user must know that isn't in the report.
5. **Elsewhere,** reply with:
   - the five scores and the overall score
   - the most severe findings
   - the absolute path to `report.html`
