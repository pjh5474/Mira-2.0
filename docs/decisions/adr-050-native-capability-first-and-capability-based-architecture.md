# ADR-50 Native Capability First and capability-based architecture

Owner direction, 2026-12-02. **Permanent:** it applies to all future features, changes, proposals and refactoring. The summary rules live in [AGENTS.md](../../AGENTS.md#principles); this record keeps the rationale.

**Context.** The Task A experiments showed two things:
- Think's 8-file brief selection degraded Writer evidence (E1).
- The existing Claude Harness, given the existing `document-review` Skill, already reviewed uploaded documents competently through the owner-direct route, with no new runtime (E2).

The earlier proposals leaned toward new pipelines, schemas and verifiers before checking what already exists.

**Decision.**
1. **Native Capability First.** Investigate before building:
   - the Think and Agents SDK capabilities: native loop, Skills, Workspace, sub-agents and programmatic turns, scheduling, human-in-the-loop and workflows;
   - the Claude Harness;
   - official and custom Skills;
   - native tools;
   - Mira's existing routes.

   The order is: reuse, configure, compose, minimal integration, then new code only for an evidenced gap.
2. **Component responsibilities.**
   - **Think** is project intelligence. It is not a brief generator, and it never narrows the user-designated originals given to document tasks.
   - **Judge** is an independent review role for any uploaded document. It proposes and never applies.
   - **Claude Harness** is the common execution environment. Approved revisions are executed through it.

   Judge is a functional role and needs no separate infrastructure.
3. **Required feature assessment.** Every proposal records:
   - the requirement;
   - the responsible component;
   - the native capabilities and Mira implementations that exist;
   - the evidence;
   - the gap;
   - the minimum implementation;
   - lower-code alternatives;
   - the acceptance criteria.

   Implementation starts only after the owner approves.
4. **Deterministic controls versus agent intelligence.** Code handles authorization, isolation, integrity, pinning, approvals, lifecycle, audit and budgets. Agents handle semantics. Clinical workflows are not hard-coded without a specific justification, and benchmark answers never enter production Skills or code.
5. **Capability-based product.** New features are compositions of Think, Judge and the Harness with authorized project context and native scheduling. Examples:
   - project questions;
   - next-action recommendations;
   - deadline awareness;
   - visit preparation;
   - change-impact analysis;
   - consistency review;
   - handoffs;
   - issue follow-up.

   **Separations that must hold:**
   - scheduled from completed;
   - inferred recommendations from confirmed obligations;
   - proposed actions from authorized ones.

   Proactive output never authorizes clinical decisions, issuance, external communication or document changes.

**Consequences.**
- The [Mira 2.0 proposal](../research/mira-2-implementation-proposal.md) was revised under these rules on 2026-12-02. It now separates what existing functionality delivers from the remaining gaps.
- Earlier ADRs that call Think the owner of the deliverable (the AGENTS.md "Agent First" wording) are superseded on component responsibilities only.

**Amendment (2026-12-02): the owner accepted ADR-50 and decided D1–D10 on the proposal.**
- **Validation tiers:** capability check, owner Studio acceptance, held-out quality and repeated robustness. Repetition is scaled to risk and to the intended conclusion.
- **Sequence:** S0 to S4. The first owner-visible milestone is S1, "Review any uploaded document".
- **Authorization:** implementation starts only when the owner authorizes a specific phase.
- [Proposal, section 7](../research/mira-2-implementation-proposal.md#7-owner-review-outcome-and-implementation-sequence-2026-12-02)
