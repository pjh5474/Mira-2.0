# Product Foundation Slice 1: simplification-first corrections (2026-12-05)

**Source:**
- the independent verification of `9b93121` (FAIL): seven findings partially closed (PF-03, PF-06, PF-08, PF-10, PF-11, N-01, N-02) and two newly introduced defects;
- the owner direction "Simplify Before Correcting".

**Status:**
- implemented locally ([ADR-65](../decisions/adr-065-slice-1-simplification-first-corrections-2026-12-05.md));
- not deployed and not pushed;
- independent verification pending;
- **Slice 1 is not accepted, and no finding is declared closed.**

The verification closed PF-02, PF-07, CV-03 and N-03, and kept the earlier closures (PF-01, PF-04, PF-05, PF-09, CV-01, CV-02). None of them was reopened or redesigned.

**Method.** For each finding, the first question was whether the path is needed in Slice 1. Paths were removed or restricted where possible; repair came last. Each focused probe was run against `9b93121` (extracted into the git-ignored `.wrangler/head-src`, run in the foreground, then removed) and against the corrected tree.

There were no paid model calls, no deployment, no push and no cloud resource change. Template seeding stays disabled. E1 and S4 evidence are unchanged.

## Paths removed, restricted or simplified

| Change | Kind | Where |
|---|---|---|
| The pre-submit authorization RPC added in ADR-64 | **Removed.** It created the new cancellation race. Dispatch authorization happens once, immediately before the dispatch commit. | `DocumentAgent.start` |
| Writer admission reads of Product registry sources | **Removed.** Size and digest come from the case's immutable registry entries. Staging is the only read, and it verifies the digest. | `DocumentAgent.start`, `inputBoundary` |
| Think's pre-staging text inspection of Product sources | **Removed.** Staging is the only read, authorized per read. Invalid text fails staging. | `workspaceSnapshot` |
| The `/api/app/me` 404 heuristic in the deployment preflight | **Removed.** No response is evidence that Product is absent. Only the owner's explicit `--no-product-data` assertion, bound to the verified target, classifies a target without an isolation level. | `classifyTarget`, `scripts/mode.mjs` |
| Separate pre-read staging check | **Simplified.** One authorization before each source read (the first one audited), plus the existing check after the last read. | Writer staging `#getInputs` |
| User cancellation | **Restricted.** Allowed only while the run is `running` (inputs staged, model executing), as decided by the agent. The UI offers it only when the run reports itself cancellable. System cancellation (revocation, deadline, budget, deletion) is unchanged. | `DocumentAgent.userAbort`, Studio abort route (Product only), Product API, `app.js` |
| Paid Product image source | **Restricted.** Only the digest-pinned prebuilt Writer image, and that exact image is part of the confirmed contract. No dynamic image path exists for Product. Studio is unchanged. | Studio API contract, `DocumentAgent.start` |
| Operator amounts over known Think spend | **Restricted.** Known measured spend is immutable. A failed settlement delivery is retried with the known amount; no operator decision is recorded. | `ProjectAgent.reconcileRequest` |
| DOCX style traversal past its limit | **Restricted.** An unresolved chain is unverified; no further Word semantics were added. | `chainSpecs` |
| Recovery request fields | **Simplified.** Typed once at the HTTP boundary, and the same object is used for the dry check and the settlement. | `recoveryInput` in `src/index.ts` |

## Findings

### New defect: Writer cancellation overwritten in the pre-submit interval

**Correction:**
- The pre-submit RPC is removed.
- After the dispatch commit, a conditional dispatch claim re-reads the run and the cancellation intent in one storage step.
- A terminal run or a recorded cancellation wins: the prompt is never submitted and the stored record is never overwritten.
- A pending cancellation is left to the guard, which settles it through the existing cancel-before-start path.

**Focused reproduction:** shim "New defect (pre-submit race)". A user cancellation during the post-commit interval (injected through the seeding RPC) settles the run. The start then neither submits nor overwrites it: `aborted` with one settlement. **Fails on `9b93121`.**

**Remaining limitation:** none beyond the existing cancel-before-start semantics.

### New defect: Studio Judge and Revision recovery lost

**Correction:**
- The generic Studio route accepts Writer, Judge and Revision bookings, behind the same affirmative booking, input and inactivity checks.
- The Product route stays Writer and Think only.

**Focused reproduction:** `test:product` "Simplify N-02 / Studio recovery": Judge and Revision bookings reconcile. **Fails on `9b93121`.**

**Remaining limitation:** none.

### PF-03: durable authorization at result boundaries and new reads

**Correction:**
- **Publication.** The admitted generation is stored with the booking (`audit.approval.execGen`). `OrganizationStore.publishDraft` decides first publication on it, synchronously, with the write: a changed generation is never published.
- **Blocked results.** The conflicts text is issued only after a final `agentAccess("delivery", execGen)`, which runs after every other I/O of the response.
- **Reads.**
  - Admission no longer reads Product source bytes.
  - Writer staging authorizes before each read.
  - Think staging was already per read; its pre-staging snapshot no longer reads Product sources.

**Focused reproduction (`test:product` "Simplify PF-03"):**
- Revoke-then-restore before first view means no draft is published, and blocked conflict text is withheld.
- Without a withdrawal the text is delivered (regression).
- The Product snapshot makes no reads.
- Shim "PF-03 (simplified)": zero registry reads at admission, one generation-carrying dispatch check.

**All fail on `9b93121`.**

**Remaining limitation:**
- Revocation is not retroactive: a draft published before the withdrawal stays.
- Invalid text in a Product source now fails Think staging instead of being marked unreadable in the catalog.

### PF-06: known measured spend

**Correction:**
- When the request's spend is known and no operator decision exists, a different amount is refused (`inconsistent_with_known_spend`), whatever the ledgers show.
- The same amount only retries delivery of the known settlement.
- The claim step re-reads the request, so spend that became known during the reads is equally immutable.

**Focused reproduction:** think-rt "known measured spend whose delivery to both ledgers failed…". A test-only `settle` failure leaves both ledgers unresolved. A different amount is refused without any decision recorded. After delivery recovers, the same amount delivers the known settlement with no reconciliation entry. **Fails on `9b93121`** (the different amount was accepted).

**Remaining limitation:** unknown spend still needs the operator decision path.

### PF-08: image identity

**Correction:**
- A Product contract includes `image`: the reference the harness would run, read from the deployment's container binding (`DocumentAgent.writerImage`).
- A paid Product contract requires an `@sha256:` reference; otherwise none is offered.
- `DocumentAgent.start` refuses an admitted image that differs from its own binding, and refuses a paid Product run without a pinned image.
- The existing staging check compares the running container's image with the expected one.

**Focused reproduction:**
- `test:product` "Simplify PF-08": a changed image changes the contract digest and needs renewed confirmation; a paid runtime with an unpinned image offers no contract.
- Shim "PF-08 (image)": unpinned and different-image refusals.

**Both fail on `9b93121`.**

During this work, the shim exposed and fixed a `null`/`undefined` comparison that would have refused unpinned echo Product runs.

**Remaining limitation:** Product echo runs may run without a prebuilt image; the contract states `image: null`.

### PF-10: traversal cap

**Correction:** a style chain not resolved to its end (16 levels, or a cycle) is **uncertain**: excluded, `complete: false`.

**Focused reproduction:** `test:product` "Simplify PF-10" covers depths 15, 16, 17 and 40. **Fails on `9b93121`** at depth 17.

**Remaining limitation:** the inspection remains a limited text-presence check (Unverified, not proof); Judge and human review are the broader assessment.

### PF-11: capability evidence

**Correction:**
- The `/api/app/me` probe is removed.
- A bound target reporting an isolation level is Product-capable, and its inventory is required.
- A bound target reporting none is refused unless the owner passes `--no-product-data`. The assertion never overrides the target binding.

**Focused reproduction:** `test:product` "Residual PF-11" (rewritten). **Fails on `9b93121`.**

**Remaining limitation:**
- Not exercised against a live environment.
- The owner assertion is a procedure, recorded in the script output.

### N-01: usage probe

**Correction:** `readSessionUsage` in the guard is bounded (`harnessCallMs`). A stalled sample counts as unavailable usage, which is the existing policy, and the deadline and budget checks run regardless.

**Focused reproduction:** shim "N-01 (usage probe)": a hanging `find` in the container. The tick completes and `deadline_exceeded` is requested. **Fails on `9b93121`.**

**Remaining limitation:** escalation is a request; it does not guarantee that external execution stopped. This is unchanged and documented.

### N-02: typed recovery input

**Correction:** `recoveryInput` requires a string `reason` and `evidence` and a finite number `costUsd`. That same object is used for the dry check and the settlement, on both routes.

**Focused reproduction:** `test:product` "Simplify N-02 / Studio recovery": object and array fields are refused with 400 on both routes, with no withdrawal. **Fails on `9b93121`.**

**Remaining limitation:** none.

## Verification (local)

| Check | Result |
|---|---|
| `tsc --noEmit` | clean |
| `npm run check` (dry-run) | pass |
| `test:product` | 48/48 |
| `test:shim` | 94/94 |
| `test-original-reader` | 29/29 |
| think-rt PF-06 | 6/6 |
| think-rt `product-staging.test.mjs` | 3/3 |
| full `test:think-rt` | 94/94 |
| `test:unit` | 51/51 |
| `test:think-safety` | 17/17 |
| `test:accounting` | 12/12 |
| `test:dev-loop` | 7/7 |
| `test:s3-contracts` | 8/8 |
| `test:studio-client` | 13/13 |

**Regression evidence (passes on both trees):** shim "PF-03: a revocation at the dispatch authorization refuses the start".

**Changed expectation:** `test:product` PF-08 (Product abort). It now asserts that cancellation is refused while preparing and accepted while running.

**E1 evidence:** the committed blobs are unchanged. The working-copy line-ending condition is recorded in [limitations](../limitations.md).

## Not done

- Not authorized: deployment, paid execution, push, a new evaluation phase, Slice 2 and historical evidence changes.
- Live preflight and real Reader checks, owner browser acceptance, and paid document-quality checks remain later gates.
