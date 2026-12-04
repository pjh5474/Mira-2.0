# Product Foundation Slice 1: closure corrections (contract level), 2026-12-04

**Status: corrections implemented locally. Targeted independent verification is pending. Slice 1 is not accepted, and no finding is declared independently closed.** Nothing has been deployed or pushed, no paid model has run, no cloud resource has changed and no account has been migrated. Template seeding was not activated. E1 and S4 evidence were not modified.

## Contents

- [Baseline and commits](#baseline-and-commits)
- [Approach](#approach)
- [Findings](#findings)
- [Verification](#verification)
- [Not fully addressed](#not-fully-addressed)
- [Deferred (accepted)](#deferred-accepted)

## Baseline and commits

**Input.** The independent closure verification of `16e88bf` returned FAIL. All eleven PF findings were only partially closed, and it raised three new High findings: CV-01, CV-02 and CV-03. That report is held by the owner.

**HEAD at start.** `fcbf03a`, a docs-only descendant of `16e88bf`. The working tree was clean.

**Commits.**

- Code and regressions: the "Slice 1 closure corrections" commit that follows `fcbf03a`.
- Documentation: the docs commit that follows it.
- Use `git log fcbf03a..` to list both. The code diff is `git diff fcbf03a <code commit> -- src scripts`.

**Decisions.** Recorded in [ADR-63](../decisions.md#adr-63-slice-1-closure-corrections-contract-level-2026-12-04).

## Approach

Each correction states the contract the system holds, not an extra check on the route where the reviewer saw a failure. The corrections are organized into five groups:

1. organization authorization and revocation;
2. legacy versus Product ownership;
3. Core execution lifecycle and accounting;
4. required content and document inspection;
5. deployment configuration and compatibility.

No authorization framework, agent, accounting subsystem or redesign was added. One unsafe administrative capability was removed instead of narrowed: organization-level PM designation (CV-01).

### Linearization point, and its limits

Every authorization decision is a **synchronous decision in the OrganizationStore**. This decision is the linearization point.

- **Locks are permanent.** Access-reducing changes lock affected conversations in the same `transactionSync` as the change. Removal, role change, unblinding, site unassignment and conversation deletion all do this. A lock never reopens, so `open → locked/deleted` is a monotone authorization generation.
- **Decisions are made after I/O.** A content-bearing response is decided by the store *after* its last external I/O. No further await follows the decision.
- **What it cannot do across objects.** Durable Objects do not serialize RPCs to each other, and container I/O cannot be recalled. A revocation that commits after the final decision does not withdraw content already delivered or bytes already inside a container.
- **Running work is cancelled through its own paths.**
  - A Writer run is checked again on every guard tick (`writer.continue`). On refusal it persists a cancellation intent, withdraws a queued prompt or aborts a running one, and settles accurately.
  - A Think turn cannot be cancelled. It is refused at its staging boundary.
  - Publication re-checks access itself.

**No retroactive withdrawal is claimed.**

## Findings

Each finding follows the same order: **contract**, **residual** (what the closure verification found), **correction**, **evidence** (the residual scenario exercised), **references**, then **limitations**.

### PF-01: export and audit authorization

- **Contract.**
  - Audit permission shows *that* actions happened, not what they touched.
  - A referenced record is shown only when the actor could reach it through the ordinary APIs now:
    - an event's target;
    - every `c-`, `v-` or `d-` id in its detail.
  - The identifiers that link an event to a private conversation (run, case, conversation, sources) are shown only to the owner of that conversation.
  - The export applies the same rule, with explicit field allowlists.
- **Residual.**
  - An owner who holds `audit.read` saw private conversation linkage in project audit details.
  - Locked conversations exported the names of revoked sources.
  - Shared versions exported their producing run and conversation.
- **Correction.**
  - `#eventView` is used by the project audit, the organization audit (targets only) and the export.
  - The export lists versions only if they are readable, with `run_id` and `conversation_id` only for the owner's own conversations, and `meta` through `#metaFor`.
  - `conversation_sources` are exported only for the owner's own conversations *and* readable versions.
  - `#metaFor` strips `runId` and `proposalId` unless the reader created the version in their own conversation.
- **Evidence.** `test-product` "PF-01 residual":
  - a PM with `audit.read` reads another user's staged-use events, and no conversation or case id appears;
  - an owner who leads a project exports, and no other user's conversation linkage appears;
  - shared-version metadata carries no `runId` or `proposalId`.

  Fails on `fcbf03a`.
- **References.** `src/product/organization.ts` (`#eventView`, `auditLog`, `exportRecords`, `#metaFor`).
- **Limitations.**
  - Audit *actions and actors* remain visible to holders of `audit.read`. That is the permission's purpose.
  - The export contains no R2 bytes.

### PF-02: legacy versus Product ownership

- **Contract.**
  - An operator route acts on an existing run only after **positive legacy ownership**: a record exists, carries no tenant, and its case (if any) is positively Studio.
  - The agent re-establishes ownership itself, inside the same object, before reading or mutating. An absent record is "unknown run", never "Studio".
- **Residual.**
  - The route checked ownership, then called the unrestricted agent method (`status`, `abort` or `usageNow`).
  - An absent run was treated as Studio.
- **Correction.**
  - `legacyRun()` in `src/index.ts` returns the classified record: legacy, `null` (absent or Product), or `"unknown"` (503).
  - `/api/tasks/<id>` returns that record and uses `operatorUsage` and `operatorAbort`.
  - The echo routes and the import route use `legacyRun`.
  - `DocumentAgent.#operatorRun()` refuses absent records, tenant records and cases whose tenancy is not positively `false`. It is called by `operatorAbort`, `operatorUsage` and every `echo*` operator method.
- **Evidence.**
  - `test-agent-shim` "PF-02: operator abort and usage act only on a positively classified legacy run" (absent and Product refused inside the agent, no abort issued).
  - `test-agent-shim` "PF-02 interleaving: … tenancy unknown is refused by the agent".
  - Both fail on `fcbf03a`.
  - Studio behaviour is unchanged (the existing shim scenarios still pass).
- **References.** `src/index.ts` (`legacyRun`, the task routes), `src/agents/document-agent.ts` (`#operatorRun`, `operatorAbort`, `operatorUsage`).
- **Limitations.** A run record's tenant is set when the run starts and never changes afterwards. That is why a classified legacy record cannot later become Product.

### PF-03 and PF-04: revocation and issuance

- **Contract.**
  - Every stage revalidates against the store's current decision:
    - reservation (admission);
    - Writer dispatch and staging, after the R2 reads;
    - Reader steps;
    - publication;
    - every content-bearing response, including errors, confirmation conflicts, draft bytes, review text and version metadata.
  - Draft issuance is decided **once, after byte verification**, by `OrganizationStore.issue()`. The final decision and its audit (issued or denied) are made together.
- **Residual.**
  - Error and conflict responses bypassed the delivery fence.
  - Export, review text and metadata were authorized before their R2 read, so a revocation during the read still issued bytes.
  - Writer staging did not re-check after the reads.
  - No running Writer was cancelled when a conversation was locked after dispatch.
- **Correction.**
  - **API.** `deliver()` in `src/product/api.ts` fences **all** statuses. On a lock it returns only `{error, reason, runId?, cancellation?}`. The abort route is fenced as well.
  - **Issuance.** `/content`, `/export`, `/review-text` and `/meta` follow one sequence:
    1. `readVersion(purpose)`, a pure decision; export attempts and denials are audited at the request stage;
    2. `verifiedBytes`;
    3. `org.issue(…, sha256)`, which audits `draft.export`, `draft.review_view`, `blinded.read`, or a denial at the issuance stage, and returns 409 if the digest changed;
    4. return, with no further await.
  - **Writer staging.** The Writer runs `writer.stage` again *after* `#getInputs` and before `stageRun`.
  - **Running Writers.** On each guard tick, `#enforceProductAuthorization` checks `writer.continue`. On refusal it persists `auth:revoked` and `abortRequested{reason:"authorization_revoked"}`. It then withdraws a queued prompt (settled as `aborted_before_start`, $0, once confirmed) or aborts a running one, and retries while a cancellation is pending.
- **Evidence.**
  - `test-product` "PF-03":
    - revocation lands after the engine response and before delivery, and the 409 confirmation conflict is replaced by the lock refusal with no contract content.
  - `test-product` "PF-04 residual":
    - revocation during the R2 read of an export: nothing is issued and `draft.export_denied` is recorded at issuance;
    - organization removal during the review-text read: nothing is issued.
  - `test-agent-shim`:
    - "Writer staging re-checks authorization AFTER its R2 reads" (revoked inside `MIRA_FILES.get`: no `stageRun` record and no staged-use record);
    - "revocation after dispatch is enforced by the guard (writer.continue)" (intent persisted, queued prompt withdrawn, settled `aborted_before_start` $0).
  - The test-product scenarios fail on `fcbf03a`. On `fcbf03a` the shim scenarios did not complete: the run timed out.
- **References.** `src/product/api.ts`, `src/product/organization.ts` (`readVersion`, `issue`, `#versionAccess`), `src/agents/document-agent.ts` (staging re-check, `#enforceProductAuthorization`).
- **Limitations.**
  - Guard-based cancellation has up to one guard tick of latency (15 s).
  - Bytes already in the container are not recalled.
  - Think turns cannot be cancelled; they are refused at staging.
  - Content delivered before the decision is not withdrawn.

### PF-05 and CV-01: membership, stale grants and PM recovery

- **Contract.**
  - Removal ends project roles and site assignments in the same transaction as the lock.
  - Reactivation restores organization membership only and clears any grant rows it finds.
  - A project role change clears `unblinded`.
  - **Admin status never authorizes access to existing project content**, which rules out self-promotion and broadening unblinded access.
  - Recovery into an existing project needs an independently authorized procedure. None exists in Slice 1.
- **Residual.**
  - Members removed by the earlier implementation kept stale rows, which reactivation made effective again.
  - CV-01: `POST /projects/<p>/pm` let an Admin designate itself PM of any project.
- **Correction.**
  - **Schema v4 migration.** It deletes `project_members` and `site_assignments` of removed members, in the migration transaction.
  - **Transactions.** `setOrgMemberStatus`, `setProjectMember`, `setUnblindingAuthority`, `setUnblinded` and `assignSite` each run mutation, audit and lock in one `transactionSync`.
  - **Reactivation.** It deletes leftover rows and audits `clearedStaleGrants`.
  - **Role change.** It clears `unblinded`.
  - **CV-01.** `designatePm` and its route are removed.
  - **Unchanged.** Project creation with an initial PM, and ordinary PM transitions by an existing PM.
- **Evidence.** `test-product` "PF-05":
  - a schema-3 fixture with stale rows is repaired by the v4 migration on reopen;
  - stale rows inserted later are cleared by reactivation, and the member gets 404 on the project;
  - two concurrent acceptances of one invitation produce one member;
  - a role change clears `unblinded`;
  - the PM route returns 404 for self-designation and other-designation, the Admin gets 404 on project content, and an ordinary PM transition still works.

  Fails on `fcbf03a`.
- **References.** `src/product/organization.ts` (migration v4, `setOrgMemberStatus`, `setProjectMember`), `src/product/api.ts` (route removed).
- **Limitations.**
  - **A project whose only PM leaves cannot be recovered in Slice 1.** Removing the sole active PM is still refused (409). Such a recovery needs a separately authorized procedure, which is not designed yet.
  - Concurrency is exercised in the Node shim, which is single-threaded. In production, serialization comes from the Durable Object input gate and `transactionSync`.

### PF-06 and CV-02: activity, Writer recovery and Think reconciliation

- **Contract.**
  - **A reserved Writer is never inferred to be inactive because its record is absent.** Reconciliation requires terminal evidence (the record) or an **irrevocable withdrawal of dispatch authority**. `DocumentAgent.withdrawDispatch()` answers:
    - `terminal` or `active` when a record exists;
    - `active` once dispatch has committed (`stage` written);
    - otherwise it writes `dispatch:withdrawn` and answers `withdrawn`.
  - `start()` refuses a withdrawn run twice: after building its record, and immediately before writing `stage` (same storage step).
  - An unreachable agent counts as active.
  - **Think paired reconciliation.** The request record, the case ledger and the experiment ledger converge on one decision:
    - every entry is read before anything is written;
    - a known spend that differs, or a different earlier reconciliation, is refused;
    - a known equal amount changes nothing;
    - the decision is persisted on the request (`think_req.reconcile`) before any ledger is written, and it is binding;
    - the request takes the amount only after both ledgers hold it;
    - interrupted applications resume (`flushSettlements`) and are idempotent.
  - **Activity is required for every Product-capable environment.** That covers any environment serving `/api/app/*`, including older Product code. A missing inventory is not inactivity. Legacy mode transitions check Product activity too, and the check stays metadata-only.
- **Residual.**
  - Writer recovery treated an absent record as not active (CV-02).
  - `nothing_to_reconcile` let the request record be overwritten, the ledgers could diverge, and the reconciliation was tested only against a stub.
  - A 404 activity endpoint without a reported isolation level was accepted.
  - Legacy transitions skipped Product activity.
- **Correction.**
  - **Writer recovery.** `writerMayRun` in `src/index.ts` (via `withdrawDispatch`) is used by Product Writer recovery and the generic reconcile.
  - **Think reconciliation.** `ProjectAgent.reconcileRequest` was rewritten; `#resumeReconciliations` was added.
  - **Activity.** `productActivity` reports `persistedSchema.organizationStore`.
  - **Mode script.** `productState` / `productActive` in `scripts/mode.mjs` remove the 404 acceptance. The `live`, `think`, `echo`, `product-*` and `shutdown` paths check Product quiescence.
- **Evidence.**
  - `test-agent-shim` (all fail on `fcbf03a`):
    - "CV-02: … withdrawn … never starts, even when the dispatch arrives later";
    - "CV-02 interval: withdrawal committed while start() is reading its inputs → refused before dispatch" (the exact reservation-to-record interval);
    - "a committed dispatch or an existing record is never withdrawn".
  - `test-product` "PF-06":
    - recovery withdraws dispatch first, and a late `startStudio` is refused;
    - a staged-but-unrecorded run is refused with `run_may_be_active`;
    - an unreachable agent returns 409;
    - the inventory reports schema 4.
  - think-rt `lifecycle.test.mjs` runs the **real** Think SDK in workerd with the real CaseLedger. Both tests fail with the `fcbf03a` ProjectAgent:
    - "PF-06: a known settled spend is never overwritten…": the request, case and experiment are unchanged, and an equal amount gives `applied:false`;
    - "PF-06: an interrupted paired reconciliation converges…": one ledger is reconciled directly; a different amount is refused and not recorded; the same amount converges with exactly one ledger entry; later calls are bound or idempotent.
- **References.** `src/agents/document-agent.ts` (`withdrawDispatch`, `start`), `src/index.ts` (`writerMayRun`, product recovery), `src/agents/project-agent.ts` (`reconcileRequest`, `#resumeReconciliations`, migration), `scripts/mode.mjs`, `scripts/think-rt/entry.ts` (test-only `ledger-reconcile` hook).
- **Limitations.**
  - The mode-script paths were exercised through their pure helpers only. They were not run against a live environment, because no deployment is authorized.
  - The production drain and deploy-during-active-run verification remain deferred.

### PF-07: usage and audit

- **Contract.**
  - A confirmed pre-execution cancellation (`aborted_before_start`, $0, nothing uncertain or unreconciled) is a **non-execution**, like `not_started`.
  - Authorization is audited as authorization (`blinded.access_authorized`).
  - Actual use is recorded by the agent *after* it happened:
    - `blinded.agent_staged`: the bytes were placed in Think's workspace or the Writer's container;
    - `blinded.agent_read`: the Reader returned a reading.
  - Without that record, the agent stops.
  - Unknown spend is never $0, and stays attributed after deletion or revocation.
- **Residual.**
  - `aborted_before_start` counted as executed.
  - Authorization was audited as use.
  - The call sites were not exercised.
- **Correction.**
  - **Ledger.** `NOT_EXECUTED_OUTCOMES` and `provenNotExecuted` in `ledger-core.ts` are used by `occupiesExecutionSlot`, `productionAttemptState` and the run accounting in `api.ts`.
  - **Store.** `recordAgentUse` in the store.
  - **Call sites.**
    - Think: after `stageWorkspaceSources` in `project-agent.ts`;
    - Writer: after `stageRun`;
    - Reader: after a successful read, before the reading is returned.
- **Evidence.**
  - `test-product` "PF-07" (fails on `fcbf03a`):
    - authorization recorded as `access_authorized` and not as staging;
    - staged and read records;
    - no record for another user's conversation or a wrong digest;
    - `provenNotExecuted` and `occupiesExecutionSlot` for `aborted_before_start`, unknown spend and uncertain spend.
  - Writer call site: `test-agent-shim` "Writer staging records the actual staging of product sources after it happened".
  - Reader call site: `test-original-reader` "CV-03 adjacent: an authorized product read completes and records the read once".
- **References.** `src/studio/ledger-core.ts`, `src/product/organization.ts` (`agentAccess`, `recordAgentUse`), `src/agents/project-agent.ts`, `src/agents/document-agent.ts`.
- **Limitations.**
  - **The Think call site is not exercised by a test.** think-rt has no OrganizationStore binding, and test-product stubs ProjectAgent. The code path is symmetric with the Writer call site and fails closed (it throws). It is reviewed, but not proven by a test.
  - The billing route stays configuration provenance, not per-call provider evidence.

### PF-08: the execution contract

- **Contract.**
  - The contract includes the **effective reservation amount** and the **run deadline**, alongside the runtime, model, policy, limits, inputs and required content.
  - The reservation is validated inside its own transaction (`expectLimitUsd`). Any difference returns `reservation_changed`, which needs renewed confirmation (409 `stale`).
  - The agent receives the **admitted settings** (runtime, model, deadline). It refuses a runtime or model mismatch and uses the admitted deadline.
  - In the retry contract, `aborted_before_start` counts as not started.
- **Residual.**
  - The reservation and deadline were outside the contract.
  - The agent read its own settings.
  - A reservation change after confirmation was not detected.
- **Correction.**
  - **Contract fields.** `contract.reservationUsd` and `runDeadlineMs` in `studio/api.ts`, via `writerReservationUsd`.
  - **Reservation check.** `reserveRun(expectLimitUsd)` returns `reservation_changed`.
  - **Admitted settings.** `admitted` is passed to `startStudio`, then `start()`, which checks it and sets `rec.deadlineMs`. The guard uses `rec.deadlineMs ?? env`.
- **Evidence.**
  - `test-product` "PF-08" (fails on `fcbf03a`):
    - other spend lands on the case during admission; the result is 409 `stale`, nothing is reserved or dispatched;
    - the Writer receives `admitted`;
    - the contract shows `reservationUsd` and `runDeadlineMs`.
  - `test-agent-shim` "PF-08: … a changed model is refused; the admitted deadline is recorded".
- **References.** `src/studio/api.ts`, `src/studio/ledger-core.ts` (`reserveRun`, `writerReservationUsd`), `src/agents/document-agent.ts` (`start`), `src/tasks/types.ts` (`RunRecord.deadlineMs`).
- **Limitations.**
  - The agent compares runtime and model only. Other contract settings (tool profile, turn limit) are bound by the contract digest at admission and are read from the deployed configuration. A deployment between admission and the agent's start is excluded by the quiescence check, not by the agent.
  - **A plain user abort whose RPC fails is not persisted.** The user gets an error and can retry. Deletion and revocation *are* persisted: the durable conversation lock plus the guard's `writer.continue` check.

### PF-09: required content

- **Contract.**
  - Evidence is validated against **each item's approved source set**: the contract's `sources` for that item, or the staged set when it names none.
  - A cited file outside that set is `source_disallowed`, which needs attention.
  - Support requires `verifiedInSources` and at least one cited file inside the set, with no disallowed citation.
  - `specified` items must cite their sources: `contractIssues` refuses a `specified` item without a citation.
  - Missing, disallowed, conflicting or unverifiable evidence is never an all-clear.
- **Residual.** An item restricted to the visit notes passed when it cited the template.
- **Correction.**
  - `evidence()` in `assessRequiredContent`.
  - The new attention value `source_disallowed`, ranked after `value_conflict`.
  - The citation requirement in `contractIssues`.
  - The UI label in `app.js.txt`.
  - An added limitation line. Whether a cited file actually supports the value is still a matter for human review.
- **Evidence.**
  - `test-product` "PF-09" (fails on `fcbf03a`):
    - visit notes only, citing the template: `source_disallowed`;
    - a mixed citation: `source_disallowed`;
    - the approved source: passes;
    - a `specified` item with no citation, a disallowed citation, or an unverified one: needs attention.
  - Both original reproductions (substituted value; empty contract) are kept and pass.
- **References.** `src/studio/required-content.ts`, `src/product/app.js.txt`.
- **Limitations.** This is not semantic verification that the cited text contains the value.

### PF-10: DOCX inspection

- **Contract.**
  - **Visibility.** Effective visibility follows Word's supported inheritance:
    - direct run properties first, then the character style (`rStyle`), then the paragraph style (`pStyle`);
    - each through its `basedOn` chain;
    - then `docDefaults`.
  - **Uncertain text.**
    - Text in a table whose style uses `vanish` is **uncertain**, as is any styled run when `styles.xml` is unreadable.
    - Uncertain text is excluded and reported as incomplete inspection.
    - An absent `styles.xml` means there are no styles.
  - **Budget.** The aggregate budget is debited by the decompression work of **every attempt**: kept parts, oversized parts, failed parts and the style part.
- **Residual.**
  - Text hidden through styles counted as visible.
  - Oversized and failed parts did not debit the budget.
- **Correction.**
  - `styleVisibility` and `visibleTextOf` with the `uncertain` count.
  - `inflate` reports the bytes inflated on every outcome.
  - `docxParts` reads `styles.xml` first and debits every attempt.
  - The implementation uses in-memory fixtures and no rendering engine.
- **Evidence.** `test-product` "PF-10 residual" (fails on `fcbf03a`):
  - hidden through a character style, a `basedOn` chain, a paragraph style or a conditional table style: all excluded;
  - a direct un-vanish beats a style;
  - a style that turns `vanish` off is visible;
  - a value only in hidden text is not `text_present`;
  - an unreadable `styles.xml` gives styled text as uncertain while unstyled text still counts;
  - three oversized parts with falsely small declared sizes exhaust the budget, and a later header is skipped ("total inspection size limit reached").
- **References.** `src/product/docx-text.ts`.
- **Limitations.**
  - Other ways to hide text are not modelled: theme or font colour equal to the background, zero font size, `w:webHidden`, field results and text boxes outside the inspected parts.
  - The inspection reports what it read. It is not proof of what a renderer shows.

### PF-11: deployment configuration and compatibility

- **Contract.**
  - **Presets.** The three Product presets set `MIRA_SEED_SETUP=false` explicitly. The local contract requires it, and the deployed status must report `snapshotSeeding: false`.
  - **Paid Writer readiness.** `product-live` requires `modelCredentialsConfigured === true` before and after the deploy. This is a boolean only; no credential is read or printed.
  - **Pre-deployment compatibility.** Before any deploy or rollback, `scripts/mode.mjs` decides compatibility:
    - a Product-capable environment needs a target with isolation level ≥ the floor (2) that reads its persisted OrganizationStore schema;
    - an environment that serves no Product API holds no Product data;
    - anything unknown fails closed.
  - Level 2 remains the floor, subject to schema compatibility.
- **Residual.**
  - Seeding was only "not true".
  - Paid readiness was not checked.
  - Compatibility was checked only after deploying.
- **Correction.**
  - `modeVars`, `productConfigIssues`, `violations`, `localTarget` and `targetCompatibility` in `scripts/lib/mode-vars.mjs`.
  - `productState` and `preflight` in `scripts/mode.mjs` are applied to the `live`, `think`, `echo`, `product-*`, `shutdown` and emergency paths. The emergency path gets the compatibility check only, not quiescence.
  - The deployment checklist documents the Dashboard, `wrangler deploy` / `wrangler rollback` and CI restrictions. **The script controls none of them.**
- **Evidence.** `test-product` "PF-11" (fails on `fcbf03a`):
  - seeding in every preset, a missing variable and an unreported or enabled status;
  - credentials configured or not;
  - `localTarget` parses isolation 2 and schema 4 from the source;
  - `targetCompatibility` returns `[]` for a non-Product environment and for schema 4. It refuses:
    - unknown capability;
    - a newer persisted schema;
    - a target below the floor;
    - an incomplete inventory;
    - HTTP 404 from older Product code;
    - a missing persisted schema.
- **References.** `scripts/lib/mode-vars.mjs`, `scripts/mode.mjs`, `docs/deployment-checklist.md`.
- **Limitations.**
  - The preflight was not run against a live environment (no deployment authorized).
  - Product capability is probed through `GET /api/app/me` with the admin bearer, where 404 means not Product-capable.
  - **An environment running `f4d29b8` or `16e88bf` Product code reports no persisted schema, so `mode.mjs` refuses to change it.** Neither commit is deployed anywhere. If one ever is, it needs a manual, owner-authorized procedure.

### CV-03: Reader authorization deadline

- **Contract.** The Product authorization RPC (`reader.check`) is bounded by the remaining turn deadline. The deadline, the closure flag and the lease are checked again **after** it resolves, immediately before each protected action: container start, lease write, staging, parser and result.
- **Residual.** A late positive reply could let the Reader cross the boundary after the deadline or after the turn closed.
- **Correction.** In `#readScopedOriginal`, `check()` runs `closedOrLate()`, then races the RPC against the deadline, then runs `closedOrLate()` again.
- **Evidence.** `test-original-reader`. On `fcbf03a` the first and third probes fail; the closure probe already passed there.
  - The RPC is held past the deadline: the result is a `deadline` refusal, returned within the deadline bound, with no container, command, staging, lease or read record.
  - The turn closes while the RPC is pending: `reader_closed`, untouched.
  - The RPC is held at a later check past the deadline: no parser, no staging, no reading.
  - The adjacent authorized read completes and records one read.
- **References.** `src/agents/document-agent.ts` (`#readScopedOriginal`, `readOriginalForTurn`).
- **Limitations.** Live Reader container integration is a separate later gate.

## Verification

**Probes.** The probes are committed regressions. They were run against the corrected tree, and against `fcbf03a` source extracted into a git-ignored folder (`.wrangler/head-src`, removed afterwards), with no worktree and no dependency change. The think-rt PF-06 tests were run with the `fcbf03a` ProjectAgent swapped in and then restored.

**Corrected tree:**

| Suite | Result |
|---|---|
| typecheck (`tsc --noEmit`) | pass |
| `test:product` | 39/39 |
| `test:shim` | 84/84 |
| `test-original-reader` | 26/26 |
| `test:think-safety` | 17/17 |
| `test:accounting` | 12/12 |
| `test:unit` | pass |
| think-rt reconciliation subset | 4/4 |
| `check` (dry run) | pass |

**Against `fcbf03a`:**

- `test:product`: 12 PF tests fail, covering PF-01 through PF-11 (no PF-02 test fails there; the PF-02 probes are in the shim).
- Shim: the CV-02, PF-08 and PF-02 scenarios fail; the run stops at the staging and guard scenarios, which do not complete.
- Reader: the two CV-03 deadline probes and the read-record probe fail.
- think-rt: both PF-06 tests fail.

**Not re-run.** The historical suites (E1 preservation, S4) were not re-run. E1 and S4 inputs are unchanged.

## Not fully addressed

1. **PF-05: no recovery path when a project's only PM leaves.** Disabling PM designation is the deliberate fix, but a project whose sole PM becomes unavailable cannot be recovered in Slice 1. Removing the sole active PM is refused (409).
2. **PF-07: the Think staged-use call site is not covered by a test.**
3. **PF-08: a plain user abort whose RPC fails is not persisted.** Deletion and revocation are persisted. The agent compares runtime and model only.
4. **PF-03: guard-based cancellation latency (≤ 15 s).** Think turns cannot be cancelled, and nothing is recalled from containers.
5. **PF-11: the preflight is unexercised against a live environment,** and environments running pre-v4 Product code need a manual procedure.
6. **PF-10: unmodelled hiding methods** (colour, size, `webHidden`).

## Deferred (accepted)

- unregistered-artifact cleanup;
- conversation purge;
- production drain;
- deploy-during-active-run verification;
- rate limiting;
- Evidence Inspector and Interactive Task Resolution;
- Today's Tasks and Work Session.

The billing route stays configuration provenance only. Live container integration is a later gate.
