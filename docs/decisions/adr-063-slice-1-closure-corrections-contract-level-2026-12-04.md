# ADR-63 Slice 1 closure corrections, contract level (2026-12-04)

**Source:** the independent closure verification of `16e88bf` (FAIL: PF-01–PF-11 partially closed; new High findings CV-01–CV-03) and the owner's instruction to correct at the contract level with existing mechanisms. Report and evidence: [closure corrections](../research/product-foundation-slice-1-closure-corrections-2026-12-04.md). **Status: implemented locally; targeted independent verification pending; slice 1 not accepted.**

Contracts (amending ADR-62):

1. **Linearization point.**
   - Every authorization decision is a synchronous OrganizationStore decision.
   - Access reductions lock conversations in the same transaction as the change. Locks never reopen, so they act as the durable authorization generation.
   - Content-bearing responses are decided after their last I/O, with no await after the decision.
   - Cross-object RPC and container I/O are not serialized. Running Writers are cancelled by the guard (`writer.continue`, persisted intent). Think turns are refused at staging.
   - Nothing delivered is withdrawn retroactively.
2. **Delivery and issuance.**
   - The product delivery fence applies to every status.
   - Draft and version issuance (`/content`, `/export`, `/review-text`, `/meta`) is decided by `OrganizationStore.issue()` after byte verification. The decision and its audit are made together.
3. **Audit and export.** A referenced record is shown only when the actor could reach it now. Private conversation linkage is shown only to that conversation's owner.
4. **Legacy ownership is positive.**
   - Operator routes and agent methods act only on a run whose record exists, carries no tenant, and whose case is positively Studio.
   - The agent re-checks in the same object. An absent run is unknown.
5. **Membership.**
   - Schema v4 removes stale grants of removed members.
   - Membership mutations, their audit and their locks share one transaction.
   - Reactivation clears leftover grants, and a role change clears unblinded access.
   - **Organization-level PM designation is removed (CV-01). Admin status never authorizes access to existing project content.**
   - Recovery of a project with no available PM needs a separately authorized procedure; none exists in Slice 1.
6. **Writer reconciliation needs terminal evidence or an irrevocable withdrawal of dispatch authority (CV-02).** `DocumentAgent.withdrawDispatch` provides the withdrawal, and an unreachable agent counts as active.
7. **Think paired reconciliation is one binding, persisted decision.**
   - The request, case and experiment ledgers converge on it, and inconsistent states are refused.
   - Interrupted applications are resumable and idempotent.
8. **Activity is required for every Product-capable environment,** including older Product code and legacy mode transitions. It stays metadata-only and fails closed.
9. **Usage.**
   - `aborted_before_start` (confirmed, $0) is a non-execution.
   - Authorization (`blinded.access_authorized`) is distinct from actual use (`blinded.agent_staged` / `blinded.agent_read`). Agents record use after it happens and stop without the record.
10. **The execution contract** includes the effective reservation and the run deadline.
    - The reservation is validated in its own transaction; a change needs renewed confirmation.
    - The agent runs only the admitted runtime, model and deadline.
11. **Required-content evidence** is validated against each item's approved sources. `specified` items must cite sources, and a disallowed citation needs attention.
12. **DOCX visibility** follows direct properties, then character style, then paragraph style (with `basedOn`), then `docDefaults`.
    - Uncertain text is excluded and reported as incomplete.
    - Every decompression attempt debits the aggregate budget.
13. **Deployment.**
    - Product presets disable template seeding explicitly, and the deployed status must confirm it.
    - `product-live` requires configured credentials (a boolean only).
    - `scripts/mode.mjs` decides target compatibility *before* deploying or rolling back: floor 2, and the target reads the persisted schema. Unknown fails closed.
    - The Dashboard, Wrangler and CI are restricted by procedure only.
14. **Reader (CV-03).** The Product authorization RPC is bounded by the remaining deadline. Deadline, closure and lease are checked again after it, before each protected action.

Not changed: the architecture, Studio behaviour, `gate.ts`, `think-gate.ts`, budgets, the deployed environment, and E1/S4 evidence. No dependency was added.
