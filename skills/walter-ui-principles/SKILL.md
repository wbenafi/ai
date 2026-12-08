---
name: walter-ui-principles
description: Walter's five UI/UX/usability principles (task efficiency, clarity and learnability, feedback and error recovery, visual hierarchy and consistency, accessibility) for designing and building any user-facing interface. Use this skill whenever you create, change, or critique anything a person will see or interact with — web pages, app screens, mobile views, components, forms, dialogs, navigation, dashboards, onboarding, empty states, error messages, settings, landing pages, or design mockups — even for small changes like adding a button, a field, or a toast, and even when the user never mentions UX, design, or usability. Not needed for purely backend, API, data, or infrastructure work with no user-facing surface.
---

# Walter UI Principles

These five principles define what "good" means for any interface we build. Apply them while you design and code, not as a cleanup step afterwards. They are grounded in ISO 9241-11, Nielsen's heuristics, Shneiderman's golden rules, Norman's design principles, Quesenbery's 5Es, and WCAG 2.2. See `references/research.md` for the evidence behind each one.

**Usability is the outcome, not a sixth principle.** An interface is usable when its intended users can finish their goals effectively, efficiently, and with satisfaction in their real context. The five principles below are how we get there. Each has a stable ID (P1–P5) so that other skills, such as the scoring skill, can refer to them.

| ID | Principle | The question it answers |
|---|---|---|
| P1 | Task efficiency | Can the core tasks be completed, and how much effort do they take? |
| P2 | Clarity and learnability | Can a first-time user understand what things are and what to do next? |
| P3 | Feedback, control and error recovery | Does the app show what's happening, prevent mistakes, and let people recover? |
| P4 | Visual hierarchy and consistency | Is the most important thing obvious, and do the same things look and behave the same everywhere? |
| P5 | Accessibility | Can people with disabilities, keyboard-only users, and low-vision users use it? |

## How to use this while building

1. **Before you write UI code, name the user and their top tasks.** Write one line for each: "<who> needs to <goal>." Every screen exists to serve one of those tasks. If you don't know the user, infer it from the product context and state your assumption.
2. **Design the main path first.** Make the most frequent task the shortest and most obvious. Then add secondary paths, edge states, and errors.
3. **Build every state, not just the happy one.** That means empty, loading, partial, error, success, disabled, and a first-time user with no data. Missing states are where most real usability failures live.
4. **Run the self-check at the end of this file** before you call the UI done. Mention any principle you deliberately traded off, and why.

When principles conflict, resolve the conflict in this order:
- **P5 is a floor, not a trade-off.** Never drop accessibility to gain minimalism or density.
- **Being explicit about irreversible actions beats speed.** P3 wins over P1 when data, money, or other people are affected.
- **Clarity for new users vs. speed for experts:** keep the visible default clear for a newcomer (P2), and add accelerators like shortcuts, bulk actions, and remembered choices for experts (P1). Don't make newcomers pay for expert features.
- **Clarity vs. minimalism:** follow the show/hide rule in P2. Don't simply remove things, and don't explain everything either.

---

## P1 — Task efficiency

Measure effort as **interaction cost**, not click count. The "three-click rule" has no evidence behind it. Users happily take more clicks when each step clearly moves them forward, and they abandon short paths that make them think, type, wait, or backtrack. Interaction cost is the sum of clicks, typing, reading, decisions, waiting, scrolling, and recovering from wrong turns.

**Do**
- Make the most frequent tasks reachable from where users already are. Put the primary action where the eye lands.
- Use smart defaults, prefill what you already know, and remember the user's last choices.
- Ask only for what's needed now. Move optional fields later or behind "Add details".
- Let people act in place (inline edit, quick actions) instead of sending them to a separate page and back.
- Give experts accelerators: keyboard shortcuts, bulk actions, search, recent items.
- Keep each step's purpose obvious so extra steps don't feel like detours.

**Avoid**
- Dead ends: any screen that offers no clear next step.
- Making people re-enter information the system already has.
- Confirmation dialogs for safe, reversible actions. Offer undo instead (see P3).
- Wizards for tasks that fit on one screen, or one giant screen for tasks that really have stages.
- Forcing a page change, or losing the user's input, just to correct one field.

## P2 — Clarity and learnability

The goal is a **self-explanatory** interface, not an **explained** one. If a screen needs paragraphs of help text to make sense, the screen is the problem; more text only covers it up. Users read about 20% of the words on a typical page, so explanatory text mostly goes unread, and it pushes down what people actually need.

**Do**
- Label things in the user's words, not internal or technical terms ("Invoices", not "Billing entities").
- Make every link and button predict where it leads: "Download report", not "Submit" or "Click here".
- Make clickable things look clickable, and non-clickable things not. Signifiers matter more than decoration.
- Show options to recognize instead of making people remember them: menus, suggestions, recent items, visible current values.
- Use familiar patterns and conventions unless you have a strong reason not to.
- Design empty states as onboarding: say what goes here and give the action that fills it.

**The show/hide rule** decides what is visible, from how often something is used, how important it is, and how risky it is:

| Kind of thing | Where it belongs |
|---|---|
| Core tasks and frequent actions | Always visible, with clear labels |
| Secondary or advanced options | One level away ("More", "Advanced", a details panel), with an obvious way in. At most about two levels deep. |
| Explanations and guidance | Right where they're needed: a hint next to the tricky field, an empty state, a one-time tip. Not a tutorial up front. |
| Irreversible or risky actions | Always explicit: state the consequence in plain words. More text is right here. |

**Avoid: over-explaining**
- Instruction paragraphs above forms, or helper text on every field, including obvious ones.
- Subtitles that just repeat the title.
- Several banners, tooltips, or coach marks competing at once.
- Onboarding carousels that appear before the user has gotten any value.

**Avoid: under-explaining**
- Icon-only buttons for anything that isn't universal. Search, close, menu, home, and share are fine on their own; most others need a text label. A tooltip isn't enough, because it doesn't work on touch and is easy to miss.
- Important actions that only appear on hover, or can only be found through gestures.
- Jargon, internal codes, or abbreviations users haven't learned.
- Empty states that say "No items" and stop there.
- Features you can only find if you already know they exist.

The core test: **could a first-time user predict what each control does without reading any help text?** If yes, extra text is noise. If no, fix the label or the signals that it's clickable first, and only then add help where it's needed.

## P3 — Feedback, control and error recovery

People should always know what's happening, feel that they're in charge, and be able to get back from a mistake. Most trust is lost in error and loading states, not on the happy path.

**Do**
- Respond to every action. Use these response-time thresholds:
  - Under ~0.1 s, the result itself is enough.
  - From ~1 s, show a loading indicator or skeleton.
  - Past ~10 s, show progress and let the user keep working or cancel.
  - Optimistic updates are good for safe actions.
- Confirm completion where it isn't visible ("Saved", "Invite sent to ana@…"), then get out of the way.
- Show system status that matters: saved or unsaved, online or offline, syncing, current filters, which step of how many.
- Prevent errors before they happen: constraints, sensible input types, disabled-with-reason states, inline validation once a field loses focus (not on every keystroke).
- Write error messages that say **what happened, why, and how to fix it**, next to where the problem is, in plain words. Keep what the user typed.
- Prefer **undo** over "Are you sure?". Keep confirmation for destructive or irreversible actions, and name the consequence ("Delete 12 photos permanently?"). Use a specific action label ("Delete photos"), not "OK".
- Always give a way out: cancel, back, close, Esc. Never trap people in a modal or a flow.

**Avoid**
- Silent failures, and spinners that never resolve.
- Generic errors ("Something went wrong", "Error 500", "Invalid input").
- Clearing a form after a failed submit.
- Layout jumps when content loads, which make people mis-click.
- Destructive actions that look the same as safe ones, or sit right next to them.

## P4 — Visual hierarchy and consistency

Hierarchy is about each screen: the most important thing should be obvious within a glance. Consistency is about all screens together: the same thing should look and behave the same everywhere. People judge visual quality in about 50 ms, and that first impression carries over to how usable and trustworthy they think the product is. Visual polish is functional.

**Hierarchy — do**
- Give each screen **one primary action**, visually dominant. Secondary actions are quieter, and tertiary ones are links or live in a menu.
- Use size, weight, color, and position (in that order of strength) to show importance. Don't make everything bold or colorful.
- Use a small type scale (about 4–6 sizes) and a spacing scale (for example, multiples of 4 or 8 px). Use space to group related things; it works better than borders and boxes.
- Keep body text readable: about 45–75 characters per line, comfortable line height.
- Remove anything that doesn't serve the screen's task. Every extra element competes with the important ones.

**Consistency — do**
- Reuse existing components, tokens, and patterns from the codebase or design system before you invent new ones. Check what's already there first.
- Use one word for one concept across the app ("Remove" vs. "Delete" vs. "Archive" should mean different things, or be one thing).
- Put the same kind of action in the same place every time (for example, the primary button always in the same position in dialogs).
- Follow platform conventions (web, iOS, Android, desktop) for navigation, gestures, and controls, unless the product has a deliberate reason to differ.

**Avoid**
- Several competing primary buttons, or many accent colors fighting for attention.
- One-off styles: a new shade, radius, shadow, or font size used only once.
- Elements that look alike but behave differently, or behave alike but look different.

## P5 — Accessibility

Accessibility is the most objectively checkable principle, and it benefits everyone (one hand busy, bright sunlight, slow connection, older eyes). Target **WCAG 2.2 AA** as the floor.

**Do**
- Contrast: at least 4.5:1 for body text, and 3:1 for large text, icons, focus rings, and the borders of form controls.
- Make everything work with the keyboard, in a logical tab order, with a clearly visible focus style. No keyboard traps.
- Use semantic elements first (`button`, `a`, `label`, headings, landmarks, lists). Add ARIA only when no native element fits.
- Give every input a visible label (placeholder text is not a label). Give every meaningful image alt text, and give decorative images empty alt.
- Give icon-only controls an accessible name.
- Never use color as the only signal. Pair it with text, an icon, or a pattern (for example, errors in red **and** with an icon and a message).
- Touch and click targets: at least 24×24 CSS px, ideally 44×44 on touch screens, with spacing between them.
- Support 200% zoom and text resizing without loss or horizontal scrolling, and respect `prefers-reduced-motion`.
- Announce dynamic changes (toasts, validation, loaded results) to assistive technology, for example with live regions.

**Avoid**
- `div`s or `span`s with click handlers posing as buttons.
- Removing focus outlines without a visible replacement.
- Information that only appears on hover, or content that auto-advances or times out without user control.

---

## Self-check before calling UI done

Go through these quickly. Each "no" is something to fix or explicitly justify.

- **P1:** Is the most frequent task the shortest path? Are there no dead ends, no repeated data entry, and are there sensible defaults?
- **P2:** Could a first-time user predict what each control does without help text? Is the show/hide rule applied, with nothing over-explained and nothing important hidden? Do empty states point to a next step?
- **P3:** Does every action give feedback? Are loading, empty, error, and success states all built? Do errors say how to fix them and keep the user's input? Is there undo or a clear confirmation for destructive actions, and a way out of every flow?
- **P4:** Is there one obvious primary action per screen? Were existing components and tokens reused? Are terms and placement consistent with the rest of the app?
- **P5:** Does it work by keyboard, with visible focus? Does contrast pass AA? Are there labels and accessible names? Is color never the only signal? Are targets big enough?

When you summarize UI work for the user, briefly mention the principles that shaped key decisions (for example, "kept advanced filters one level away (P2) so the main list stays scannable"). It explains the choices and keeps the vocabulary shared.
