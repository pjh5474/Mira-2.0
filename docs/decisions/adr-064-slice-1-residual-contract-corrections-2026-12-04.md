# ADR-64 Slice 1 residual contract corrections (2026-12-04)

**Source:** the independent targeted residual closure verification of `369f37d` (FAIL: PF-02, PF-03, PF-06, PF-07, PF-08, PF-10, PF-11 and CV-03 residual; new N-01–N-03) and the owner's instruction to fix them at the authoritative boundaries. Report and evidence: [residual corrections](../research/product-foundation-slice-1-residual-corrections-2026-12-04.md). **Status: implemented locally; independent verification pending; slice 1 not accepted; no finding declared closed.** PF-01, PF-04, PF-05, PF-09, CV-01 and CV-02 are unchanged.

Contracts (amending ADR-63):

1. **Cross-cutting invariants.** Product and lifecycle code follows invariants I-1 to I-8 ([architecture](../architecture.md#product-foundation-approved-2026-12-04-slice-1-implemented-closure-corrections-adr-63-pending-targeted-verification), [review checklist](../development.md#product-contract-invariants-adr-64)):
   - validate before irreversible mutation;
   - re-decide authorization after external I/O, with durable invalidation;
   - bounded enforcement that fails closed;
   - merge, never overwrite, lifecycle state;
   - one canonical value and one atomic claim;
   - audit effects, not intentions;
   - one derivation of effective settings;
   - unknown is not absence.
2. **Recovery (PF-02, N-02).**
   - A Writer recovery is validated against the named case's ledger (the entry exists, its role is Writer, and the ledger's reconcile rule accepts the input) before any dispatch withdrawal.
   - `withdrawDispatch` is bound to `{caseId, runId}` and writes nothing on a mismatch.
3. **Execution authorization generation (PF-03).**
   - OrganizationStore schema v5 adds `conversations.exec_gen`.
   - Losing `execution.approve` increments it in the membership transaction.
   - Writer checks carry the admitted generation, so a revoke-then-restore never revives an admitted run.
   - Writer starts re-check after input reads and before submission. Think staging re-checks before each source read and write.
4. **Writer guard (N-01).**
   - Each tick runs cost, then deadline or budget abort, then escalation, then authorization.
   - Every external call is bounded.
   - Guard state is merged and the first abort is kept.
   - Authorization that stays unanswered for 4 passes fails closed.
5. **Think reconciliation (PF-06).** The amount is canonical at 1e-6. The decision is claimed after the last asynchronous read in one synchronous, conditional write. A loser is refused without mutation, and same-amount callers use the winning decision.
6. **Staging audit (PF-07).** Only identities returned by the staging operation are recorded.
7. **Effective settings (PF-08).**
   - `runtime/writer-settings.ts` is the single derivation.
   - The complete admitted settings (runtime, model, turn cap, tool profile, disallowed tools, image mode, deadline, reservation, generation) are passed and persisted.
   - A mismatch is refused at start and at staging.
8. **DOCX (PF-10).** `vanish` specified at more than one style level, or over a hidden default, is uncertain (excluded and reported).
9. **Deployment target (PF-11).**
   - The preflight binds the inspected host to the target by version identity (`wrangler deployments status --env dev`).
   - "No Product" needs a bound version that reports no isolation level and the Worker's own JSON 404.
   - Anything else fails closed. A rollback target must read schema 5.
10. **Reader (CV-03, N-03).** The post-parser audit is bounded inside the reader lifecycle. Authorization, deadline, closure, cancellation and lease are re-checked before a reading is returned.

Not changed: `gate.ts`, `think-gate.ts`, budgets, Studio behaviour, the deployed environment, and E1/S4 evidence. No dependency was added.
