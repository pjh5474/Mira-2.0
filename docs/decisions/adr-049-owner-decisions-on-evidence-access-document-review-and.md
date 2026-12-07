# ADR-49 Owner decisions on evidence access, Document Review and output contracts

Owner decision, 2026-12-02, on the [targeted improvement proposal](../research/taska-targeted-improvement-proposal.md). The evidence-loss investigation is accepted as the basis for the next design iteration. **Implementation, deployment and paid execution are not authorized.**

- **Option 1b adopted as a principle.** User-uploaded documents and project documents explicitly selected for the task go to the Writer as originals by default, within the authorized task scope.
  - Raising the file cap alone is not enough.
  - Think supplements this evidence with context and guidance rather than acting as a selection bottleneck.
  - The same principle applies to Review.
  - Authorization, integrity, version pinning, digests, privacy and resource boundaries are preserved.

  This adopts the direction of ADR-48; its implementation design still needs approval. Which case uploads count as user evidence stays open (ADR-48 decisions 1–2): SOPs and registers uploaded as case references are organizational knowledge, not user evidence. Inputs beyond the Writer limits are refused or selected by the owner, never trimmed silently.
- **Direct Evidence runs before implementation changes.**
  - It uses the owner-direct Writer route with the byte-identical Sol production instructions (letter `868b4286…`, handoff `b47ad828…`).
  - Each run gets the full reference set and its own template.
  - Differences from production are recorded, and the briefs are not modified.
  - It is prepared only: the owner authorizes and operates.
- **Document Review is a core product feature.** It covers standalone review of CRA-authored or external documents and integrated review of Mira artifacts.
  - **First experiment:** a standalone review of checked copies of Sol's drafts in a fresh case.
  - **Its inputs:** the original request and the packet.
  - **Withheld from it:** Writer notes, Think's reply, the briefs, the answer key, the evaluations and the known-deficiency reference.
  - **Scope:** review only.
- **Responsibilities:**
  1. Think understands the task and retrieves context.
  2. Judge reviews and proposes evidence-grounded corrections.
  3. The user approves, rejects or defers each one.
  4. The Claude Harness applies approved revisions to the pinned version.
  5. Judge re-reviews for implementation accuracy and unintended changes.

  Judge never modifies the original. Existing capabilities (the Judge route, `document-review`, revise, `document-revision`) are reused; no separate runtime is assumed. The value of Review does not depend on it finding errors absent from the Writer notes.
- **P1 redesigned** as a per-deliverable output-to-template binding covered by the approval digest. An ambiguous multi-template association reports "not verified" and never falls back to the first template. Implementation is deferred until the design is approved.
- **Evaluation reference.** The owner preserves the Grok evaluation and prepares the known-deficiency reference outside the execution workspace. The review agent never receives it. Both evaluations stay separate.

**Amendment (2026-12-02): execution authorized, with deployment pending an explicit go.**
- **Product order:** A (quality parity), then C (Document Review), then B (Project Intelligence, the long-term differentiator), on shared evidence-access and project-context foundations.
- **Authorized:** one `mode:live` deployment of the unchanged code, at most $3.00 in reservations, two Direct Evidence Writer runs (verbatim instructions only), one Standalone Review run on the direct route (explicitly not a Judge runtime test), echo restoration, and default case budgets.
- **Not authorized:** retries, other arms, revisions, budget increases and code changes.
- **Experiment execution decisions:** recorded in the [proposal, section 10](../research/taska-targeted-improvement-proposal.md#10-execution-decisions-and-phase-0-2026-12-02).
- **Owner-only reference:** recorded by path, hash and freeze time only, with the mandatory finding as the opaque ID `J-01`.

**Amendment (2026-12-02): Phase 1 executed and Phase 2 offline work completed.**
- **Execution:** three runs passed every gate ($1.48 total estimated spend, no retries) and echo was restored (`c1aeb6f7`). This is execution success only. Document quality (Experiment 1) and review capability (Experiment 2) remain pending the independent assessments.
- **Experiment 2:** the mechanical verification is frozen. The developer session does no semantic scoring.
- **Experiment 1:** the blind bundle is prepared, with the mapping owner-only. The evaluation prompt is pending from the owner.
- **Recorded limitations:**
  - the historical-analysis overlap;
  - treatment-revealing text in one arm, not redacted;
  - the review documents are identical to one Experiment 1 arm, so the two evaluations stay separate.

[Results](../experiments/taska-direct-evidence-review-01-results.md)

**Amendment (2026-12-02): Experiment 1 assessed.**
- Arm-H is the original Sol drafts and Arm-R is Direct Evidence.
  - **Grok:** 96 and 96, Met.
  - **GPT:** 66 and 78, Not met on A2 and S1-03.
- **Recorded separately, not averaged.**
- **Minimum Clinical Acceptance:** unresolved pending owner adjudication of the A2 and S1-03 discrepancy.
- **The GPT result for the byte-identical Sol draft changed** from 84 (Met) on 2026-12-01 to 66 (Not met). It is recorded as an evaluator inconsistency.
- **What Direct Evidence changed:** it removed the evidence-access defects attributed to the 8-file selection. It did not resolve A3-authority or the A2 and S1-03 question.
- **No design decision is taken from this single run.**

**Amendment (2026-12-02): Experiment 2 closed and the Mira 2.0 proposal submitted.**
- **Review capability:** PASS. Both independent evaluators accepted J-01→F-01, J-02→F-06, J-03→F-02 and J-04→F-03.
- **Overall:** qualified acceptance.
- **Limitations, preserved as the owner stated them:**
  - F-01's correction covers only two of the four appointments;
  - J-08, J-09 and J-11 were missed;
  - J-10 could not be assessed;
  - severity is overstated, and editorial items are mixed in;
  - F-10 breaks the single-artifact field;
  - some citations are composite or overbroad;
  - detection does not establish correction completeness.
- **Experiment 1:** the A2, S1-03 and A-false discrepancies remain unresolved.
- **Proposal:** the [Mira 2.0 implementation proposal](../research/mira-2-implementation-proposal.md) is **proposed, not adopted**. Implementation needs owner authorization.
