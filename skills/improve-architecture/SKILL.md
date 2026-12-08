---
name: improve-architecture
description: Investigate code architecture and propose senior-level improvements before implementing them. Use when the user asks to improve, review, refactor, clean up, restructure, modularize, de-duplicate, scale, or assess the architecture of specified code, files, modules, services, or an entire codebase. If code is specified, focus on that code; if not, inspect the whole available codebase for architectural improvements.
disable-model-invocation: true
---

# Improve Architecture

## Overview

Act as a senior developer and software architect. Investigate the code first, present a concise menu of architectural improvements, ask the user which items to implement, then implement only the selected items.

Good architecture means:

- Minimize duplicated code and duplicated concepts.
- Keep responsibilities cohesive instead of scattered across unrelated files.
- Preserve scalability through clear boundaries, extension points, and predictable data flow.
- Improve maintainability through simpler modules, stable contracts, and readable naming.
- Keep tests isolated, focused, deterministic, and close to the behavior they verify.

## Workflow

1. Determine the review scope.
   - If the user provides files, snippets, modules, tickets, or a failing area, focus there.
   - If no code is specified, inspect the whole repository starting from project structure, package manifests, routing/entry points, shared modules, and tests.
   - If the repository is huge, sample the most architecturally central areas first and say what was sampled.

2. Explore before judging.
   - Use fast searches such as `rg` and `rg --files`.
   - Read enough call sites, tests, configuration, dependency manifests, and nearby modules to understand existing patterns.
   - Identify duplication, scattered responsibility, unstable boundaries, over-coupling, poor data flow, fragile tests, missing seams for extension, and complexity that makes change risky.
   - Prefer the repository's existing style and abstractions over generic architecture advice.

3. Parallelize when useful.
   - If the user or current instructions permit subagents and the task has independent investigation surfaces, spawn agents for bounded sidecar analysis such as "inspect test isolation", "inspect duplication in feature modules", or "inspect data-access boundaries".
   - Do not delegate the immediate blocking step.
   - Give each worker a clear scope, ask for file paths and evidence, and avoid overlapping write ownership during implementation.

4. Present potential improvements before editing.
   - Do not implement architectural changes until the user chooses which proposals to apply, unless the user explicitly asked to auto-implement.
   - Keep the list actionable and evidence-based. Avoid vague advice such as "improve structure" without concrete files and a concrete proposal.
   - Prefer 3-7 high-signal items. Merge duplicate findings that share the same root cause.

5. Implement selected improvements.
   - Make focused, incremental edits that preserve behavior.
   - Update or add isolated tests when the change affects behavior, contracts, or shared utilities.
   - Avoid broad rewrites unless the user selected a broad proposal.
   - Do not revert user changes or unrelated work.
   - Verify with the repo's relevant lint, typecheck, test, or build commands when feasible.

## Improvement List Format

Use this shape for each proposed item:

```markdown
### A1. Summary Title

Files involved:
- `path/to/file.ext`
- `path/to/other-file.ext`

Why:
Briefly explain the architectural smell, risk, or maintenance cost, grounded in observed code.

What we can improve:
Describe the target quality: less duplication, clearer boundary, better scalability, tighter tests, simpler data flow, etc.

Proposal:
Describe the concrete change to make, including likely implementation steps and test updates.
```

After the list, ask the user to choose item IDs to implement. Example:

```markdown
Which improvements should I implement? You can reply with IDs like `A1, A3`, say `all`, or ask me to refine one proposal first.
```

## Investigation Heuristics

Look for:

- Repeated business logic, validation rules, constants, mapping tables, queries, or UI flows.
- Features whose logic is split across distant files without a clear boundary.
- Shared modules that know too much about specific features.
- Modules with mixed responsibilities such as data access, transformation, rendering, and side effects in one place.
- Dependency direction problems, circular imports, or framework details leaking into domain logic.
- Tests that require unrelated systems, shared global state, real network calls, clocks, or broad fixtures when a smaller unit would work.
- Naming, folder structure, or APIs that make the next likely feature harder than necessary.

Prefer proposals that:

- Reduce future change cost.
- Preserve public behavior.
- Can be implemented and tested in a clear sequence.
- Match existing framework, language, and repository conventions.
- Improve a real architectural pressure point rather than applying a pattern for its own sake.

## Final Response After Implementation

Summarize:

- Selected improvements implemented.
- Key files changed.
- Verification commands run and their result.
- Any remaining risks or follow-up items.
