# ADR-62 Slice 1 review corrections PF-01–PF-11 (2026-12-04)

**Source:** independent review of `f4d29b8` against `dcb462d` (overall FAIL) and the owner disposition of 2026-12-04: all eleven findings must be resolved before controlled synthetic product acceptance; the approved architecture stays unchanged; focused correction round only. Closure report and evidence: [review corrections](../research/product-foundation-slice-1-review-corrections-2026-12-04.md). Code: `16e88bf`. **Status: corrections implemented locally, independent closure verification pending; slice 1 not accepted.**

Contracts adopted. They are coherent ownership and authorization contracts, not route guards.

1. **Ownership is decided from records, never from storage prefixes or requests.**
   - Operator routes classify a case or run as tenant, Studio, absent or unknown. They refuse tenant cases as unknown and refuse **unknown** with 503.
   - The Document Agent derives its input boundary from the run's own case record and enforces it itself.
   - Direct operator tasks stage only operator uploads.
2. **Organization ownership confers no content authority.**
   - The portability export is owner-only and allowlisted.
   - Content-bearing records appear only where the owner could read them through the ordinary APIs.
   - Audit targets and details appear only where the owner may audit.
3. **One agent-boundary authorization (`agentAccess`)**, re-checked:
   - at Writer admission (immediately before the reservation) and after dispatch (cancel on refusal);
   - at Writer staging, Think staging and every Reader step;
   - at product response delivery.

   Access-reducing changes lock affected conversations eagerly and permanently. Already-delivered content is not withdrawn; Think turns cannot be cancelled and are refused at staging.
4. **Drafts leave Mira only through the audited export.**
   - `draft.export` and the DRAFT filename are required.
   - Bytes are verified against the registered version (size and SHA-256).
   - Attempt, denial, issued response and failure are recorded separately.
   - Reviewers without export permission get a read-only text view.
5. **Membership lifecycle:**
   - invitations expire (7 days) and are revocable, checked in the accepting transaction;
   - Directory discovery is repairable;
   - status changes are authorized against the stored role;
   - reactivation restores organization membership only;
   - a project keeps an active PM (designation is the recovery path); the platform may reinvite an owner only when none is active.
6. **Usage is derived, not stored.** Organization usage is computed from the case ledgers, which are the authoritative settlement records. It separates bookings, executions, settled known spend, unknown spend (never zero) and reconciliations. Blinded material is audited where agents actually stage or read it.
7. **Execution confirmation binds an execution contract** (`mira.execution-contract/1`):
   - the proposal and inputs, the template, the required-content contract, the effective instructions, the model and runtime, the policy and the limits;
   - by digest, displayed before confirmation; any change needs renewed confirmation;
   - the approver is recorded with the reservation;
   - admitted, duplicate, refused and confirmation-required starts are audited;
   - Product exposes abort and retry; deleting a conversation cancels its active Writer runs.
8. **Required content:**
   - product proposals declare a contract (an empty one needs a rationale);
   - specified values are checked against the approved value;
   - missing, invalid or contradictory evidence always needs attention;
   - an explicit contract is not proof that every requirement was identified.
9. **DOCX inspection** counts only visible text, is bounded per part and in aggregate, and reports incomplete inspection as such.
10. **Product recovery and activity:**
    - a metadata-only activity inventory that fails closed is part of the mode script's quiescence check;
    - product recovery keeps coupled settlement;
    - a Think entry is reconciled only through its paired request/case/experiment path.
11. **Deployment recipes:**
    - explicit `product-echo`, `product-think` and `product-live` presets with a local configuration contract; the existing echo, think and live recipes are unchanged;
    - the Product isolation level is reported by the Worker; **rollback floor 2** once Product data exists.

**Rollback floor (owner decision 2026-12-04):** Product Isolation Level 2 is the minimum rollback floor for any environment once Product data exists. It is a minimum security compatibility requirement, not a guarantee that every Level 2 deployment is compatible with future persisted schemas: each rollback target must also read every schema and record shape already written (ADR-61 §7). The restriction applies to every deployment and rollback path: `scripts/mode.mjs`, `wrangler deploy`, `wrangler rollback`, the Cloudflare Dashboard (deployments, versions, gradual rollouts) and any CI or other path. Only `scripts/mode.mjs` checks it automatically.

Dependency cleanup incident (recorded 2026-12-04): see the [closure report](../research/product-foundation-slice-1-review-corrections-2026-12-04.md#dependency-cleanup-incident-2026-12-04).

Not changed: the architecture, Studio behaviour, the Think and paid gates (`gate.ts`, `think-gate.ts`), budgets, the deployed echo environment, and E1/S4 evidence. Deferred:
- drain gate;
- deploy during an active run;
- conversation storage purge;
- rate limiting;
- Evidence Inspector, Today's Tasks, Work Session platform and Interactive Task Resolution;
- orphan sweep for never-registered draft bytes.
