# ADR-65 Slice 1 simplification-first corrections (2026-12-05)

**Source:** the independent verification of `9b93121` (FAIL: PF-03, PF-06, PF-08, PF-10, PF-11, N-01 and N-02 partially closed; two new defects) and the owner direction "Simplify Before Correcting" (prefer removing or restricting a path over adding guards; no new lifecycle framework or recovery subsystem). Report: [simplification corrections](../research/product-foundation-slice-1-simplification-corrections-2026-12-05.md). **Status: implemented locally; independent verification pending; slice 1 not accepted; no finding declared closed.** PF-02, PF-07, CV-03 and N-03 (closed by that verification) and the earlier closures are unchanged.

Decisions (amending ADR-64):

1. **Removed paths:**
   - the pre-submit authorization RPC;
   - Writer admission reads of Product registry sources (registry size and digest are authoritative; staging is the only, verified read);
   - Think's pre-staging text inspection of Product sources;
   - the `/api/app/me` 404 heuristic in the deployment preflight.
2. **Execution lifecycle.**
   - A conditional dispatch claim after the dispatch commit: a terminal run or a recorded cancellation wins, so the prompt is never submitted and the record is never overwritten.
   - Product user cancellation is allowed only in the run's authoritative `running` state (`DocumentAgent.userAbort`); the UI offers it only then.
   - System cancellation (revocation, deadline, budget, deletion) is unchanged. Duplicate starts stay prevented by the deterministic run id.
3. **Authorization at result boundaries.**
   - The admitted generation is stored with the booking (`audit.approval.execGen`). First publication (`OrganizationStore.publishDraft`) and blocked-result text delivery are decided on it.
   - Writer staging authorizes before each source read.
4. **Recovery.**
   - Known measured Think spend is immutable; a failed delivery is retried with the known amount.
   - Recovery fields are typed at the HTTP boundary.
   - The Studio generic route keeps Writer, Judge and Revision recovery. The Product route stays Writer and Think only.
5. **Product execution settings.** A paid Product run uses only the digest-pinned prebuilt Writer image. The exact image is part of the confirmed contract, and the agent refuses any other. Studio experimentation is unchanged.
6. **Document inspection.** An unresolved style chain (traversal limit or cycle) is Unverified. No further Word semantics are added; the inspection remains a limited text-presence check.
7. **Deployment.**
   - A target is identified by version binding.
   - A target reporting no Product isolation level is refused unless the owner explicitly asserts it holds no Product data (`--no-product-data`). The assertion never overrides the binding.
8. **Guard.** The usage probe is bounded. A stalled sample is unavailable usage (the existing policy), and time-based enforcement always runs.

Not changed: `gate.ts`, `think-gate.ts`, budgets, Studio behaviour other than recovery-input typing, the deployed environment, and E1/S4 evidence. No dependency was added.
