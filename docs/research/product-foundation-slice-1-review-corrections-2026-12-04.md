# Product Foundation slice 1: review corrections PF-01 to PF-11 (2026-12-04)

**Status: corrections implemented locally; independent closure verification pending.** Slice 1 is **not accepted**, and none of these findings is declared closed. That is for the independent closure verification. Nothing was deployed; no paid model call, push, cloud-resource or account change was made. The deployed echo version `0e3ae6b9` is unchanged.

- **Review:** independent review of `f4d29b8` relative to `dcb462d` (overall FAIL). The historical [checkpoint](product-foundation-slice-1-checkpoint-2026-12-04.md) (`ce15dd0`) stays valid as written.
- **Code commit:** `16e88bf` (code and regressions). The documentation commit follows it.
- **Cumulative implementation diff:** `git diff dcb462d..16e88bf -- src scripts`; corrections only: `git diff a807e4d..16e88bf`.
- **Architecture:** unchanged ([ADR-62](../decisions/adr-062-slice-1-review-corrections-pf-01pf-11-2026-12-04.md)).

## Verification summary (local, 2026-12-04)

### Reproduction of the original failures

The script `repro.mjs` (11 probes) uses only API calls compatible with the reviewed code. It was appended to the original `scripts/test-product.mjs` in a scratch worktree at `a807e4d`, whose `src/` and `scripts/` equal `f4d29b8`.

| Run | Original tests | PF probes |
|---|---|---|
| Reviewed code | 24/24 pass | **all 11 FAIL** (each original failure reproduced) |
| Corrected code (appended to the new suite) | – | **all 11 pass** (47/47 overall) |

The script and its outputs were scratch material and are not committed. The equivalent, stronger regressions are committed in `test:product`.

### Suites

| Suite | Result |
|---|---|
| `test:product` | **36/36**: the 24 original tests, adapted where a contract intentionally changed (see PF-05, PF-08, PF-09), plus 12 new PF and matrix-H tests |
| `test:shim` | **74/74**: two new DocumentAgent scenarios (input boundary refusal; product admission refusal with tenant attribution). The provenance scenario now expects `billingRoute`. |
| `test:think-safety` | 17/17 |
| `test:accounting`, `test:unit`, `test:utilities`, `test:studio-client` (13/13), `test:selftest-shim` (26/26), `test:utility-shim` | pass |
| `test:think-responses`, `test:luna-compat`, `test:timeline-b`, `test:recover-reply`, `test:s3-contracts`, `test:dev-loop`, `test:e1r`, `scripts/test-original-reader.mjs` | pass |
| `typecheck` | pass |
| `check` (wrangler dry-run bundle) | pass |

**E1 evidence: not passing, unchanged.** `verify:e1-evidence` reports the same 43 raw-byte (CRLF/LF) differences the reviewer recorded, so `test:e1-preservation` fails on the first changed hash. These are pre-existing differences in the local working copy of git-ignored `runs/think-feasibility/`. They were not modified, normalized or regenerated, and they are not counted as passing. S4 and E1 evidence, and the untracked S4 calibration material, were not touched.

## Findings

Each entry gives the original failure, root cause, correction, regression coverage, remaining limitations, and any owner decision needed. File references are to `16e88bf`.

### PF-01 Organization export exposes content beyond the owner's authority

- **Original failure:** the owner export dumped every table, including other users' private conversations, documents in projects the owner cannot read, Writer notes, assessments and audit details.
- **Root cause:** organization ownership was treated as authority over content; the export had no boundary or field allowlist.
- **Correction:** `OrganizationStore.exportRecords` (`src/product/organization.ts`):
  - Owner-only.
  - Organization structure with allowlisted fields: organization, members, invitations, projects, roles, sites and assignments.
  - Documents, versions and reviews only where the owner can read them now (`#canRead`, the ordinary rule), and only the owner's own conversations and their sources.
  - Audit:
    - full rows for organization-level events when the owner holds `org.members`, and for projects where the owner holds `audit.read`;
    - otherwise only id, time, actor, action and project, with no target and no detail.
  - The response states the boundary. Usage is not exported; it is derived from the ledgers.
- **Regression:** `PF-01` in `test:product`. The owner is not a member of P1: no P1 document, version, draft, review note, conversation or case ID appears, and no P1 audit detail. The admin gets 403.
- **Remaining limitations:** content in projects the owner cannot read is not exportable by anyone in one step; each authorized user sees their own scope. A privileged clinical-data export was deliberately not built.

### PF-02 Legacy operator paths bypass tenant isolation

- **Original failures:**
  - `/api/tasks` staged arbitrary storage keys, including product registry keys.
  - Tenant classification treated an unreadable case or run as "not a tenant" and let the operator route proceed.
  - The agent's input loading trusted the keys it was given.
- **Root cause:**
  - Authorization by route-specific guards over physical prefixes.
  - A fail-open `.catch(() => null)` in tenant classification.
  - No boundary at the agent layer.
- **Correction:**
  - `src/index.ts`:
    - tri-state classification (`caseTenancy`, `runTenancy`, `operatorRefusal`): tenant → hidden 404/409; unknown → **503**;
    - applied to the run, ledger, Think-admin, purge, import, echo-diagnostics, reconcile and project-ask routes;
    - `/api/tasks` accepts only operator uploads `inputs/<uuid>/<name>`.
  - `CaseLedger.tenancy()` gives an existence-aware classification.
  - `src/agents/document-agent.ts`:
    - `inputBoundary` decides the allowed inputs from the run's **own case record**, never the request:
      - a direct task: operator uploads only;
      - a Studio case: its registered files, its `studio/<caseId>/` objects and its own runs' artifacts, never `org/` keys;
      - a product case: exactly its registered source versions, its request objects and its own runs' artifacts.
    - It fails closed when the case cannot be read. `start()` refuses before reading any byte.
  - Studio's own case routes already answered tenant cases as unknown and fail closed on an unreadable case (unchanged).
- **Regression:**
  - `PF-02` (`test:product`): direct task with a product key → 400; boundary truth table; unreadable ledger → 503 on the ledger, purge, reconcile, project-ask and Think-admin routes; unreadable run → 503.
  - Shim `PF-02`: the real DocumentAgent refuses a Studio run with an `org/` key and records `settledWorkerVersionId`.
- **Remaining limitations:**
  - Studio's `/api/studio/*` uses its own token and case-level guard (unchanged).
  - The `inputs/` namespace is shared by all operator uploads (operator scope, synthetic only).

### PF-03 Revocation and concurrency gaps

- **Original failures:**
  - A revoke-then-restore between requests left the conversation open.
  - Authorization was checked only at the route entry, so a revocation during admission, dispatch, staging or Reader execution did not stop the work.
  - Results could be delivered after revocation.
- **Root cause:** lazy, per-request revocation and check-then-act admission.
- **Correction:**
  - `organization.ts`:
    - every access-reducing mutation calls `#lockRevoked(userId)`: site unassignment, unblinding off, project role change, removal, and organization removal;
    - it durably locks each open conversation whose sources the user can no longer read. Locks are permanent (contract preserved).
    - `agentAccess(purpose)` is the single re-check used at every agent boundary.
  - `src/studio/api.ts` (`startRun`): `authorize("admit")` runs after every earlier await and immediately before the reservation; a refusal reserves nothing. `authorize("dispatched")` runs after dispatch; a refusal cancels through the run's own abort path, which settles it.
  - DocumentAgent:
    - `writer.admit` in `start()`;
    - `writer.stage` immediately before inputs cross into the container (audited for blinded sources);
    - the Reader re-checks `reader.check` at every `check()`: before the boundary, after start, before and after staging, and before returning.
  - ProjectAgent: `think.stage` immediately before a product turn's sources are staged.
  - Product API: a delivery fence re-checks access before any successful response leaves the Worker.
  - Already-dispatched work:
    - Writer: cancelled, settled by its own path, and never published (conversation locked; publication re-checks).
    - Think: has no cancellation entry point. It settles normally, and its staging and reads are refused.
    - Already-delivered content is not claimed to be withdrawn.
- **Regression:**
  - `PF-03` uses deterministic interleavings via stub hooks:
    - revoke-then-restore → locked, and agent purposes refused;
    - revocation during admission → 409, no reservation, no dispatch;
    - revocation during dispatch → 409, abort called;
    - revocation during an ask → response suppressed.
  - Shim `PF-03`: the real DocumentAgent refuses a product run at `writer.admit` and stamps the tenant.
- **Remaining limitations:**
  - No cancellation for an in-flight Think model call; it completes within its booking.
  - Text already shown to the user cannot be withdrawn.
  - The ProjectAgent `think.stage` call site is typechecked but runs only with a real Think turn; the decision it calls is covered at store level.

### PF-04 Draft download bypasses export authorization

- **Original failures:**
  - Draft bytes were served through `/content` without `draft.export`, without the DRAFT filename and without audit.
  - Bytes were not verified.
  - Attempts and issued responses were indistinguishable.
- **Root cause:** one content path for all document kinds; a size-only check.
- **Correction:**
  - `readVersion(purpose)`:
    - `view` refuses draft bytes;
    - `export` requires `draft.export` and audits `draft.export_attempt` or `draft.export_denied`;
    - `review` (draft.review or draft.export) audits `draft.review_view`;
    - blinded reads are audited.
  - `src/product/api.ts`:
    - `verifiedBytes` compares size and SHA-256 with the registry before sending; a mismatch → 410 with `draft.export_failed` or `document.content_failed`;
    - `draft.export` is recorded only when a verified response is issued;
    - new read-only `/review-text` (verified visible text) for reviewers without export permission.
  - The UI no longer links draft bytes outside the export.
- **Regression:** `PF-04`: content path 403; export 200 with the DRAFT name and a matching digest; same-size substitution → 410; a reviewer gets export 403 and review-text 200; all five audit actions present. The adapted original test asserts `draft.export_attempt` and `draft.export`.
- **Remaining limitations:** "issued" means the verified response was constructed and returned; delivery to the browser is not observable.

### PF-05 Invitation and membership lifecycle

- **Original failures:**
  - Expired or revoked invitations could be accepted.
  - A failed Directory link stranded a member.
  - An Admin could restore an Owner through reactivation.
  - Reactivation implicitly restored project, site and unblinding grants.
  - Removal could leave a project without an active PM.
- **Root cause:** checks outside the accepting transaction; authorization on the current status instead of the stored role; no grant lifecycle.
- **Correction (`organization.ts` schema v3, additive `expires_at`; 7-day TTL):**
  - Acceptance runs entirely inside `transactionSync`: exact email, single use, revocation and expiry.
  - A repeat by the same user answers `already: true`, so the link can be retried. **Intentional contract change: the original test expected 404 there.**
  - `/me` repairs Directory discovery from the organization's own membership.
  - Invitation revocation: organization admins, owner invitations only by an owner, and a platform route.
  - Status changes are authorized on the stored role, whatever the status:
    - Admins can neither remove nor reactivate Owners;
    - removing the last active Owner is refused;
    - removal ends project roles and site assignments (audited) and locks conversations;
    - reactivation restores organization membership only (`projectGrantsRestored: false`).
  - PMs:
    - removing the sole active PM is refused (409);
    - `designatePm`, `POST /projects/<p>/pm` (organization admins), is the recovery path;
    - `setProjectMember` counts only active PMs.
  - Platform recovery: an owner invitation only when no active owner exists.
- **Regression:** `PF-05`: expiry (clock advanced), revocation, Directory repair, Admin vs Owner both directions, non-restoration of grants, sole-PM refusal and recovery, platform owner invitation refused with an active owner.
- **Remaining limitations:**
  - The PM designation has no UI control yet (API only); invitation revocation does.
  - Expired invitations are not purged.

### PF-06 Product activity and recovery

- **Original failures:**
  - The deployment quiescence check (`mode.mjs activeRuns`) saw only Studio cases and the experiment ledger, not Product executions.
  - No scoped recovery existed.
  - The generic reconcile could split a Think entry's coupled settlement.
- **Root cause:** product cases are deliberately absent from the Studio index; there was no metadata-only inventory.
- **Correction:**
  - `GET /api/admin/product/activity` (`productActivity`, `src/index.ts`):
    - Directory organizations → `activityCases()` → ledger accounting views;
    - returns only IDs, roles and states (active, uncertain, unknown spend), with no titles, names or content;
    - **503 with `complete:false`** when any organization or ledger is unreadable.
  - `scripts/mode.mjs activeRuns` includes it and fails closed. A 404 is accepted only from a deployment that reports no Product isolation level, i.e. older code with no Product executions.
  - `POST /api/admin/product/recovery`:
    - Writer entries reconcile through `CaseLedger.reconcile` with the run-activity probe;
    - `think-` entries go only through `ProjectAgent.reconcileRequest` (request, case and experiment together).
  - `reconcileRun` refuses Think entries unless `paired`. The generic `/api/admin/reconcile` refuses product cases.
- **Regression:** `PF-06`: activity lists an open product reservation; metadata only; an unreadable organization → 503; generic reconcile → 404; scoped Writer recovery applied; Think recovery routed to the paired path; `reconcileRun` paired rule.
- **Remaining limitations:**
  - No drain gate (ADR-61 §6, unchanged; not built by direction).
  - The activity scan is sequential, so it is a cost for very large organizations.

### PF-07 Usage and blinded-use audit

- **Original failures:**
  - Organization usage was an upsert snapshot taken when a conversation was opened, so later settlements, deleted conversations and stale snapshots were lost or overwritten.
  - Unknown spend displayed as $0.
  - Blinded access by agents was not recorded at use.
- **Root cause:** usage stored as a view-time copy instead of derived from the authoritative ledgers.
- **Correction:**
  - `usageScope()` returns the authorized conversations with attribution; deleted and locked conversations are kept.
  - `src/product/api.ts`:
    - derives rows from each case ledger (`runAccounting`): runs, executed, active, reserved (a booking, not a cost), settled USD, **unknown-spend runs**, reconciled;
    - `complete` is false when a ledger is unreadable.
  - The `usage` table is no longer written, which removes stale overwrites. It is idempotent by construction.
  - The UI shows unknown spend as unknown.
  - Blinded use is recorded as `blinded.agent_use` with its purpose at the actual staging boundaries: Think stage, Writer stage and Reader read. It reuses the existing audit and accounting.
- **Regression:** `PF-07`: a settled unknown-spend run is counted as unknown, not $0; a deleted conversation's settled Think spend stays attributed; `blinded.agent_use` with purpose recorded. The reproduction probe shows that a settlement after the last view was lost on the old code.
- **Remaining limitations:**
  - Amounts are estimates, not provider billing (unchanged).
  - Schema v2 usage rows written before this change are no longer read.

### PF-08 Execution confirmation does not bind the material settings

- **Original failures:**
  - Approval bound only the proposal digest; the material settings were not shown before confirmation; changes did not require renewed approval.
  - The approver was not recorded; admission, refusal, duplicates and replays were indistinguishable.
  - Product lacked cancellation; deleting a conversation did not define what happens to its active work.
- **Root cause:** the Studio paid-confirmation flow was reused without a contract of the full execution.
- **Correction (`src/studio/api.ts`):**
  - `mira.execution-contract/1` covers:
    - the proposal ID and digest, retry origin and every input (name, digest, role, origin);
    - the bound template and digest, and the required-content contract with values, bases, reasons, sources and rationale;
    - the effective instruction version and digest;
    - runtime, simulation, model, paid flag, execution policy, maximum turns, tool profile and image mode;
    - the per-run and per-case limits.
  - Its SHA-256 is computed by the same admission code; a GET preview reserves nothing.
  - A product start must name exactly that digest. Otherwise it gets 409 `needsConfirmation` with the contract (`stale` if a different digest was named).
  - The reservation's run audit records `approval {by, contractSha256}`.
  - The product API audits `execution.admitted`, `execution.duplicate`, `execution.refused` (with reason) and `execution.confirmation_required`. Replays return the same run, flagged `duplicate`.
  - Product exposes the existing abort (`/runs/<id>/abort`) and the retry of a not-started attempt.
  - Conversation deletion aborts active Writer runs through their own abort path (settlement preserved) and audits `conversation.delete_work`. Think work is handled as in PF-03.
  - The UI shows the contract before confirmation.
- **Regression:** `PF-08`: changed limit → 409 stale with the new contract; approver and digest in the run audit; abort; delete with active work. Adapted original execution test: contract shown, unconfirmed → 409, wrong digest → 409 stale, nothing dispatched before confirmation, replay → same run and no second dispatch.
- **Remaining limitations:**
  - The contract records the instruction digest, not the full text (the text is in the run).
  - The model provider's server-side configuration is outside the contract.

### PF-09 Required-content contract

- **Original failures (reviewer's reproductions):**
  - Specified `research@example.invalid`, Writer-reported and document value `frontdesk@example.invalid` → `text_present`, `needsAttention=false`.
  - No items and no ledger → `needsAttention=false`.
  - A missing contract was indistinguishable from "nothing required".
- **Root cause:**
  - The check verified the Writer's own value, not the approved one.
  - An absent contract and an absent ledger defaulted to clear.
- **Correction (`src/studio/required-content.ts`, schema `/3`):**
  - `contractIssues` validates the contract:
    - missing contract;
    - empty contract without a rationale;
    - duplicates;
    - `specified` without a value;
    - `to_resolve_from_sources` without sources;
    - sources not staged.
  - Product proposals must declare a valid contract when saved (`CaseLedger.proposeDocument`, tenant cases). `ProductionInput.requiredContentRationale` distinguishes a justified empty contract. The Think tool description explains it.
  - Per item:
    - a `specified` item is checked against the **approved** value, and a differing reported value is `value_conflict`;
    - `owner_reserved` always needs owner action;
    - `to_resolve_from_sources` needs reported verification in staged sources (`source_unverified` otherwise);
    - duplicate entries are `ledger_duplicate`, or `ledger_conflict` if they differ.
  - A missing or invalid contract or ledger is never an all-clear.
  - The Writer instruction now says that specified values are used exactly (a contradiction is blocked, never substituted) and that each item is reported exactly once (`WRITER_INSTRUCTIONS_VERSION 2026-12-04.2`).
  - Incomplete drafts are kept with truthful limitations, and human review remains required.
  - The limitations state that an explicit contract does not prove every requirement was identified.
- **Regression:** `PF-09`: both exact reproductions; empty-unjustified, missing and justified-empty; ledger conflict; unstaged source; basis gaps; product proposals without a contract or rationale refused at save. The original assessment test was adapted: `specified` items are now checked against the approved value (an intentional change), and the source-resolved item names its sources.
- **Remaining limitations:** text matching is exact and normalized only for case and whitespace. Equivalent formatting (for example dates written differently) is reported as a conflict or not found, i.e. it fails closed.

### PF-10 DOCX inspection

- **Original failures:**
  - Deleted revisions, field instructions and hidden text counted as document text.
  - Decompression was unbounded.
  - Unreadable parts were silently treated as absent.
- **Root cause:** a regex over all `<w:t>` text, and an unbounded inflate.
- **Correction (`src/product/docx-text.ts`, same minimal reader):**
  - A tag scanner emits only visible run text. It excludes `w:del`, `w:moveFrom`, `w:instrText`, `w:delInstrText`, `w:delText`, `mc:Fallback` and runs with `w:vanish` (unless off), and keeps tabs, breaks and paragraphs.
  - Each part is limited by its declared and actual expanded size (8 MiB, streamed and cancelled at the limit), with a 24 MiB aggregate and an entry cap.
  - Skipped, unsupported and unreadable parts are recorded, and `complete` is false.
  - The assessment reports `not_found_in_inspected` when a value is not found and the inspection is incomplete. Absence in inspected parts is never reported as absent.
- **Regression:** `PF-10`: deleted, deleted-run, field-instruction and hidden text excluded; inserted and visible text kept; numeric entities decoded; per-part and aggregate limits; a falsely small declared size cannot bypass the streamed limit; the assessment reports incompleteness.
- **Remaining limitations:**
  - Not a full XML parser (unusual namespace prefixes are not recognized).
  - Comments, objects, charts and images are not read (unchanged).

### PF-11 Deployment recipe

- **Original failures:**
  - The Think recipe left the proposal tool off.
  - The per-role policy was left to a vars file.
  - There were no independent, inspectable product configurations and no rollback floor.
- **Root cause:** product workflows were assembled from development modes.
- **Correction (`scripts/lib/mode-vars.mjs`, `scripts/mode.mjs`):**
  - Explicit presets, each naming `MIRA_EXECUTION_POLICY`:
    - `product-echo`: the echo recipe plus `legacy`; every model execution disabled.
    - `product-think`: Think with workspace, originals and the proposal tool, a simulated Writer, `per-role`.
    - `product-live`: as `product-think`, plus the paid Claude Writer with **explicit** `--writer-run-usd` and `--writer-case-usd`, separate from the Think experiment cap.
  - `productConfigIssues` is the local contract check for workspace, originals, document production, policy, the paid and Think settings and budgets. `node scripts/mode.mjs product-config <mode>` prints the variable set and its check without deploying.
  - `violations()` checks the product presets, including policy and proposal tool.
  - A legacy mode never verifies under `per-role`.
  - Rollback floor:
    - `PRODUCT_ISOLATION_LEVEL = 2` (`src/runtime/execution-policy.ts`), reported by `/api/studio/status`;
    - `PRODUCT_ROLLBACK_FLOOR = 2`;
    - every mode verification in `mode.mjs`, emergency echo included, refuses code below the floor.
  - The existing echo, think and live recipes are byte-identical to before (the deployed echo environment is unchanged).
- **Regression:** `PF-11`: presets pass; `product-live` without Writer budgets throws; the reviewer's recipe fails the contract (proposal tool, policy); the floor; legacy under `per-role`; the real Worker status reports policy, isolation level and proposal tool. `test:think-safety` 17/17 unchanged.
- **Remaining limitations:**
  - The scripts still target `--env dev` (unchanged).
  - Nothing was deployed or exercised against Cloudflare.
- **Owner decision (2026-12-04): approved.** **Rollback floor (owner decision 2026-12-04):** Product Isolation Level 2 is the minimum rollback floor for any environment once Product data exists. It is a minimum security compatibility requirement, not a guarantee that every Level 2 deployment is compatible with future persisted schemas: each rollback target must also read every schema and record shape already written (ADR-61 §7). The restriction applies to every deployment and rollback path: `scripts/mode.mjs`, `wrangler deploy`, `wrangler rollback`, the Cloudflare Dashboard (deployments, versions, gradual rollouts) and any CI or other path. Only `scripts/mode.mjs` checks it automatically. The correction itself remains pending independent closure verification.

## Section 6: plan discrepancies and adjacent risks

| Item | Disposition |
|---|---|
| Run ownership and tenant attribution | **Corrected.** Product run records carry `tenant` {org, project, user, conversation} (from the case, at start). Usage attribution comes from the case ledgers through `usageScope`. |
| R2 publication interruption and orphan cleanup | **Corrected in part.** Draft identity and key are derived from the run, so a retry after an interrupted registration rewrites the same key and registers it. Only a definitive store refusal deletes the object, and the registered key is never deleted. **Limitation:** bytes written for a run whose conversation is never viewed again stay unregistered until a cleanup or purge exists (bounded to one object per run; no sweep built). |
| Evidence traceability for a CRA | **Acknowledged limitation; Evidence Inspector deferred.** The draft metadata carries `derivedFrom` (version IDs, names, digests), the approved proposal digest, the execution approval, the Writer ledger with cited sources and locations, and the assessment. The `/meta` route now returns `derivedFrom`. A full Evidence Inspector is deferred: out of slice 1 scope by direction. |
| Minimum missing-information and blocking-conflict handling | **Corrected to the minimum.** A blocked Writer run shows its blocking-conflicts report (bounded, digest-verified) in the conversation. Required-content attention distinguishes owner action, unresolved, blocked, conflict and unverified. Interactive Task Resolution is deferred by direction. |
| Terminal provenance of refused executions | **Corrected.** `#refuse` records `settledWorkerVersionId`; product refusals are audited `execution.refused` with the reason. |
| Per-run billing-route provenance | **Corrected as configuration provenance.** `deployment.billingRoute`: `none_echo`, `direct_api_key`, `ai_gateway_byok_alias`, `ai_gateway_stored_key_or_unified_billing` or `unconfigured`. Which route actually billed a request (a stored key or Unified Billing) is not observable from the Worker; this is stated, not inferred. |
| Timeout classification | **Corrected.** A timed-out image inspection or manifest read is reported as a timeout, not as a mismatch or "no container". |

Deferred, and why:
- The drain gate and a deploy during an active run (ADR-61 §6; directed: no full production drain mechanism).
- Conversation storage purge (prerequisite for genuine multi-user use, unchanged).
- Rate limiting.
- The full Evidence Inspector, Today's Tasks, the Work Session platform and generalized Interactive Task Resolution (directed out of scope).

No approved acceptance requirement was redefined.

## Intentional contract changes visible to existing tests

1. **Invitation re-accept by the same user:** now 200 `already:true` (was 404). Single use against others is unchanged and still tested.
2. **Specified required-content items:** checked against the approved value, not the Writer's reported value.
3. **Product Writer starts:** require the execution-contract digest.
4. **Audit action names:** `execution.approve` became `execution.admitted`, `execution.duplicate`, `execution.refused` and `execution.confirmation_required`. `draft.export` is now preceded by `draft.export_attempt`.
5. **`assessment.schema`:** `mira.required-content-assessment/3`.
6. **Organization usage response:** the rows now carry `runs`, `executed`, `active`, `reservedUsd`, `settledUsd`, `unknownSpendRuns`, `reconciledRuns` and `complete` (was `usd`/`uncertain` from a snapshot table).

## Dependency cleanup incident (2026-12-04)

Recorded at the owner's request. To run the reproduction probes against the reviewed code, a scratch git worktree was created in the session scratchpad with a directory junction to the project's `node_modules`. Removing it with `git worktree remove --force` after the documentation commit `f095766` followed the junction and **deleted the contents of the project's `node_modules`**. Source, commits, evidence (E1, S4, `runs/`) and untracked files were not affected (`git status` clean; `package.json` and `package-lock.json` unchanged).

Restoration: `npm ci --ignore-scripts` from the unchanged lockfile (357 packages; no new dependency, no version change), then `npm rebuild` to run the install scripts as a normal install would; npm reported that the user's `allowScripts` policy blocked the scripts of 5 packages, as it does for any install. A stray `npx tsc --version` before the reinstall fetched an unrelated `tsc@2.0.4` into the npx cache only; it was not added to the project. After restoration every suite listed above was re-run once with the same results (E1 still 43 differences). Lesson: never link shared dependency folders into scratch worktrees, or unlink them before removal; never use `--force` removal on a tree containing junctions.

## Next step

Independent closure verification of PF-01 to PF-11 against `16e88bf`. Then, separately authorized: account and Access preparation, deployment, and synthetic owner acceptance.
