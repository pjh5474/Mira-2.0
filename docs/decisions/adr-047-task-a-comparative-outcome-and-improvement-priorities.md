# ADR-47 Task A comparative outcome and improvement priorities

Owner decision, 2026-12-01. It records the outcome of the first Task A comparison and orders the improvement work. **Implementation is not authorized.** [Comparison 2](../experiments/taska-comparison-2-results.md) · [Blind evaluation](../experiments/taska-blind-evaluation-results.md)

**Outcome.** Two independent blind evaluations (Grok / independent GPT) scored four arms against the frozen 100-point rubric. They are kept separately, without an averaged score:

| Arm | Grok | GPT | Minimum clinical acceptance |
| --- | ---: | ---: | --- |
| Independent Claude | 96 | 96 | met |
| Independent GPT | 96 | 96 | met |
| Mira Luna | 61 | 40 | not met |
| Mira Sol | 96 | 84 | met |

The evaluators disagree on S1-03 for arm C and on A-false for arms C and D. Independent CRA validation of the answer key and human correction-time measurement remain outstanding.

**Conclusions (one exploratory synthetic benchmark; not to be generalized):**
- Mira has not demonstrated superior document quality over direct general-purpose AI.
- Sol showed substantially better task decomposition and evidence use than Luna in this case.
- The existing Claude Harness Writer showed useful document production and template preservation.
- **Primary improvement candidates:**
  - **Evidence accessibility:** each Writer saw at most eight files, and drafts reported withheld records as "not supplied".
  - **Task-level context loss:** between Think and Writer.
  - **Missing post-production semantic review.**

**Priorities:**
- **P0-A Evidence Accessibility**
- **P0-B Post-production Semantic Review**
- **P1 Explicit Output Contract.** This covers the deferred template-association finding: Writer verification uses the first template of a run. Template binding should become an explicit, authorized per-deliverable output contract within the existing proposal and approval contracts, not an association inferred from the generated artifact. There is no one-template-per-proposal restriction.
- **P2 Model Selection**
- **P3 Presentation Quality**

The next task is "Task A Comparative Evaluation Closure and Targeted Improvement Planning".
