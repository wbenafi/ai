# report.json schema

Write `report.json` in the report folder, next to the `screenshots/` folder. Then run `scripts/build_report.py <report-folder>`. The script builds both HTML reports from this file. Don't write the HTML yourself: the script keeps the layout consistent across reviews, computes the weighted overall score, and checks the data.

Paths in `evidence` fields are relative to the report folder (for example, `screenshots/t2-04-payment-error.png`). Supported media: PNG, JPEG, WebP, and GIF screenshots; WebM, MP4, and MOV recordings.

```json
{
  "app": "Agenda Animal — event logging",
  "date": "2026-11-08",
  "environment": "http://localhost:3000 (local dev)",
  "viewports": ["390×844", "1440×900"],
  "tools": ["Playwright", "axe-core 4.10"],
  "users": "Farm staff logging reproductive events on a phone, often outdoors and one-handed.",

  "weights": { "P1": 0.25, "P2": 0.25, "P3": 0.15, "P4": 0.25, "P5": 0.10 },

  "tasks": [
    {
      "id": "T1",
      "goal": "Farm staff wants to log a heat event for a cow",
      "source": "inferred",
      "result": "completed",
      "steps": 9,
      "shortest": 6,
      "notes": "Hesitated at the animal picker: search is hidden behind an icon."
    }
  ],

  "not_covered": ["Offline mode (couldn't simulate in this environment)"],

  "scores": {
    "P1": {
      "score": 7,
      "coverage": "full",
      "rationale": "All core tasks complete; T1 needs 3 extra steps because of the hidden search (F2). Defaults are remembered between entries (S1).",
      "evidence": ["F2", "S1"]
    },
    "P5": {
      "score": 5,
      "coverage": "partial",
      "coverage_note": "Screen reader not tested.",
      "rationale": "…",
      "evidence": ["F1"]
    }
  },

  "findings": [
    {
      "id": "F1",
      "principle": "P5",
      "severity": 3,
      "task": "T1",
      "screen": "Log event",
      "observed": "The Save button text has 2.9:1 contrast against its background.",
      "measure": "2.9:1 (needs 4.5:1)",
      "evidence": ["screenshots/t1-05-log-event.png"],
      "confidence": "observed"
    }
  ],

  "strengths": [
    {
      "id": "S1",
      "principle": "P1",
      "text": "The last-used animal group and event type are preselected on the next entry.",
      "evidence": ["screenshots/t1-07-second-entry.png"]
    }
  ],

  "evidence": [
    { "path": "screenshots/t1-01-home.png", "caption": "T1 start: home screen" },
    { "path": "screenshots/t1-05-log-event.png", "caption": "T1: log event form" }
  ]
}
```

## Field notes

- `scores` needs all five principles, P1–P5. `score` is 1–10; whole numbers are typical.
- `coverage` is `full` or `partial`. Add a `coverage_note` when it's partial.
- `weights` is optional; the defaults are shown above. The script normalizes weights that don't sum to 1, and says so.
- `tasks[].source` is `provided` or `inferred`.
- `tasks[].result` is one of `completed`, `difficulty`, `failed`, or `stopped` (stopped before a final step that would have had real-world effects).
- `findings[].severity`: 4 critical, 3 major, 2 minor, 1 cosmetic.
- `findings[].confidence`: `observed` or `inferred`.
- `findings[].measure` is optional, for measured values such as contrast ratios, step counts, or load times.
- `evidence` (top level) lists every screenshot and recording in walkthrough order, each with a caption. Captions are reused wherever the file appears.

## What the script outputs and checks

- **`report.html`** is self-contained. Every screenshot is embedded once, recordings are embedded too, and the file has its own light/dark styles and a click-to-enlarge viewer. It works offline and can be sent to anyone.
- **`report.t3.html`** is for inline display in T3 Code. It uses T3's theme variables and has no page background or banner, and it references screenshots by absolute path, which T3's HTML tools embed themselves. It omits the full evidence gallery to stay under T3's size limit.
- **Warnings** (printed after the build) cover:
  - missing files
  - unknown IDs cited in rationales
  - findings with no evidence
  - a principle scored above its severity ceiling (4 if it has a critical finding, 6 if it has a major one)
  - weights that don't sum to 1
  - a T3 file that's too large

  Resolve the warnings, or explain the exception in the rationale, then rebuild.
