# Research behind the principles

Read this when you need to justify a design decision, settle a disagreement about a principle, or explain where a rule comes from. You don't need it for day-to-day building.

## Usability as the umbrella

- **ISO 9241-11:2018** defines usability as the extent to which specified users can reach specified goals with effectiveness, efficiency, and satisfaction in a specified context of use. Effectiveness covers accuracy and completeness. Efficiency covers the resources spent (time, effort). Satisfaction covers the user's physical, cognitive, and emotional responses. Because usability covers all of these, the principles treat it as the overall outcome, not as one item among the others.
- The practitioner frameworks overlap heavily, and P1–P5 are their shared themes:
  - **Nielsen's 10 heuristics** (1994; wording refreshed in 2020)
  - **Shneiderman's 8 golden rules**: consistency, universal usability, informative feedback, dialogs that yield closure, error prevention, easy reversal, user in control, reduced short-term memory load
  - **Norman's principles**: affordances and signifiers, feedback, mapping, constraints, conceptual models
  - **Quesenbery's 5Es**: effective, efficient, engaging, error-tolerant, easy to learn

| Principle | Main sources |
|---|---|
| P1 Task efficiency | ISO effectiveness and efficiency; Nielsen #7 (flexibility and efficiency of use); NN/g's interaction cost |
| P2 Clarity and learnability | Nielsen #2 (match to the real world), #6 (recognition over recall), #10 (help); Norman's signifiers; 5Es "easy to learn"; UEQ perspicuity |
| P3 Feedback, control and recovery | Nielsen #1 (system status), #3 (control and freedom), #5 (error prevention), #9 (error recovery); Shneiderman 3–7; 5Es "error-tolerant"; UEQ dependability |
| P4 Hierarchy and consistency | Nielsen #4 (consistency and standards), #8 (aesthetic and minimalist design); Shneiderman #1; Lindgaard's first-impression research; the aesthetic-usability effect |
| P5 Accessibility | WCAG 2.2 AA; Shneiderman's "universal usability" |

## Key findings behind specific rules

- **Clicks aren't the metric (P1).** Joshua Porter's UIE study analyzed 8,000+ clicks across 620 tasks and found that click count did not predict task success or satisfaction. Users kept going for up to 25 clicks when they felt they were making progress. Track interaction cost and dead ends instead. https://articles.centercentre.com/?p=17
- **Interaction cost (P1)** is the sum of the mental and physical effort users spend to reach a goal (NN/g). https://www.nngroup.com/videos/interaction-cost/
- **People don't read interfaces (P2).** Nielsen estimates users read about 20% of the words on an average page (at most 28%), and read about half the text only on pages of 111 words or fewer. https://faculty.washington.edu/farkas/TC510-Fall2011/NielsenHowLittleDoUsersReadDF.pdf
- **Progressive disclosure (P2).** Move advanced or rarely used features to a secondary level, which makes apps easier to learn and less error-prone. Two things must be right: the split between primary and secondary, and an obvious path from one to the other. https://www.nngroup.com/articles/progressive-disclosure/
- **Icon labels (P2).** In icon tests, text labels next to icons outperformed icons alone, and when only one is used, text beats the icon. Tooltips should not be the only way to understand an action. https://cxl.com/icon-usability-testing/ · https://v2.design.alberta.ca/examples/show-a-label-on-an-icon-only-button
- **Response-time limits (P3).** Nielsen: about 0.1 s feels instant, about 1 s keeps the user's flow of thought, and about 10 s is the limit of attention. These set when feedback, loading indicators, and progress bars are needed.
- **First impressions (P4).** Lindgaard et al. (2006) found that visual appeal is judged within about 50 ms, and those judgments stay stable at longer exposures. Through a halo effect, appeal carries over to perceived usability and credibility. https://websiteoptimization.com/speed/tweak/blink/
- **Accessibility (P5).** WCAG 2.2 adds criteria for target size (2.5.8, minimum 24×24 CSS px), focus not obscured, dragging alternatives, consistent help, redundant entry, and accessible authentication. These overlap strongly with P1–P3 for everyone, not only disabled users.

## What the principles deliberately leave out

- **Satisfaction and delight** need real users to measure (SUS, UMUX-Lite, UEQ, SUPR-Q). P4 covers the visual-appeal side that can be judged by inspection.
- **Trust and AI transparency** apply only to some products. When building AI features, also make AI involvement visible, show sources or reasoning where it matters, keep the human in control of consequential actions, and make AI actions reversible. These are extensions of P3.
