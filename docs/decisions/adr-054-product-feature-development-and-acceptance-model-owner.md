# ADR-54 Product feature development and acceptance model (owner decision 2026-12-03)

**Status:** adopted as a future development principle. It changes nothing now: the S3/S4 scope and sequence are unchanged, and no new feature development is authorized.

- **Core System** work keeps the current gate-based, step-by-step development and verification.
- **Product-facing features**, once development reaches them:
  - each agreed feature is delivered as a complete, end-to-end CRA workflow;
  - implementation, integration and regression testing are internal; routine implementation steps and minor technical decisions need no owner approval;
  - the owner tests the finished feature directly as a CRA user, with acceptance as close to one click as reasonably possible;
  - acceptance weighs practical usefulness, output quality, accuracy, usability, workflow completeness and time savings, not automated test results alone;
  - the feature is improved iteratively from real user feedback;
  - no unnecessary research phases, excessive documentation or artificial gates for routine features.
- **Boundaries.** Security controls, clinical accountability, data-access restrictions, paid-execution approvals and human approval of consequential actions still apply. A feature that introduces a genuinely new core-system capability, security boundary or material architectural change may still warrant its own gate.
