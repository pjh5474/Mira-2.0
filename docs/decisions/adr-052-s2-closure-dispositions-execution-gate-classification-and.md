# ADR-52 S2 closure dispositions, execution-gate classification and knowledge-access direction (owner decisions 2026-12-03)

**Context:** S2 is implemented, corrected (CR-1 to CR-3, `cdf7de5`) and verified on an echo deployment (`1f4bbeb9`: `studio-auth` 30/30, `studio-e2e` 55/55). [S2 record](../experiments/s2-approve-revise-rereview.md) · [R-CI follow-ups](../research/r-ci-decision-followups.md) · [Combined findings](../research/r-ci-combined-architecture-findings.md)

**Decisions:**

1. **S2 findings.**
   - **Dispositions:** CR-4 to CR-7 are accepted as documented, with no further implementation change.
   - **Closure is not proof:** the server enforces closure identity, authorization, scope and completeness (an unreported location is `not_reported`, never implemented). Whether a modification was actually made is a model assessment, plus the acceptance diff, and is never described as deterministic proof of correct modification.
2. **Execution gate.**
   - **Classification:** the mutual exclusion of Think and paid Claude is a **development-time execution and spending policy**, not a fundamental runtime dependency.
   - **Scope of change:**
     - Simultaneous activation and concurrent execution of Think, Writer, Judge and Revision are a future limited policy change: per-role execution switches plus concurrent-execution verification, considered at the integration stage. Existing accounting, authorization, isolation and lifecycle controls are preserved.
     - Live Think Consultation is a separate candidate that needs a justified communication mechanism.
   - The gate is not modified now.
3. **Knowledge contracts C1–C5:** accepted as the architectural direction.
   - **C1:** copying controlled documents into a case is acceptable for initial experiments. It is **not** the permanent shared-library architecture.
   - **C4:** the conversation-deletion gap (case purge does not empty the Think session) is an explicit privacy and lifecycle readiness issue.
   - No shared library and no identity change now.
4. **`clinical-core`:**
   - the reuse assessment is accepted;
   - prefer the one general Skill over role-specific duplicates;
   - after S2 acceptance, its incremental benefit may be measured separately from direct Company Knowledge access;
   - it is not added to the Judge yet.
5. **Container network.** Enforced egress restriction is a **mandatory readiness item** before any real company or clinical data. Absence of observed network use is not evidence of enforced isolation. No network change now.
6. **Next step.**
   - The owner gives the S2 predeclaration package to an independent evaluator, who completes Stage 1.
   - The service stays in echo.
   - Paid execution waits for a completed predeclaration and explicit owner authorization.
   - No further implementation, deployment, paid execution or architecture change is authorized.
