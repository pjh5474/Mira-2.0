# Product Foundation Slice 1: residual contract corrections (2026-12-04)

**Source:** the independent targeted residual closure verification of `369f37d` (FAIL), and the owner instruction "Product Foundation Residual Contract Corrections".

**Status:**
- implemented locally ([ADR-64](../decisions/adr-064-slice-1-residual-contract-corrections-2026-12-04.md));
- not deployed and not pushed;
- independent verification pending;
- **Slice 1 is not accepted, and no finding is declared closed.**

**Preserved closures.** PF-01, PF-04, PF-05, PF-09, CV-01 and CV-02 were not reopened or redesigned.
- CV-02's withdrawal is now additionally bound to a case and run (N-02).
- Its earlier scenarios still pass.

## Method

Every reproduction below is a new test. Each new probe was run against the source of `3183b7c` (the tree before this change) and against the corrected tree:
- **Old source:** extracted with `git archive` into the git-ignored `.wrangler/head-src`, then removed. The new test files were copied in and run in the foreground.
- **Shim:** `MIRA_SRC_ROOT`.
- **Product, Reader and think-rt suites:** run from that directory.

"Fails on old" means the assertion of the defect fails on `3183b7c`. "Regression evidence" means a test that passes on both trees: it protects behaviour without reproducing a defect.

There were no paid model calls, no deployment, no push, no cloud resource change and no account migration. Template seeding stays disabled. E1 and S4 evidence are unchanged (see "Verification").

## Cross-cutting invariants

These are recorded in [architecture](../architecture.md) and as a review checklist in [development](../development.md).

| # | Invariant |
|---|---|
| I-1 | **Validate before irreversible mutation.** Ownership, identity, role and input are validated against the authoritative record before the first irreversible step. A wrong-target or invalid request writes nothing. |
| I-2 | **Authorization is re-decided after external I/O,** before each boundary crossing (input read, source transfer, staging, dispatch, delivery). A withdrawn authority is durable: it is not revived by a later restoration (generation). |
| I-3 | **Enforcement is not hostage to lookups.** External calls inside lifecycle enforcement are bounded. Spending and deadline protection run first. Authorization that cannot be established fails closed after a stated bound. |
| I-4 | **Merge, never overwrite, lifecycle state.** Guard state is merged into the stored state in one storage step. The first cancellation reason and time are kept. A stale snapshot is never written back. |
| I-5 | **One canonical value, one atomic claim.** A monetary amount is canonicalized once to the ledger precision. A binding decision is claimed after the last asynchronous read, in one synchronous step, and only if unclaimed. A loser is refused without mutation. |
| I-6 | **Audit records effects, not intentions.** An audit of staged or read content uses the identities returned by the operation that performed it. |
| I-7 | **One derivation of effective settings.** The approved contract, the admitted settings and the executed configuration come from one function. A mismatch is refused, never substituted. |
| I-8 | **Unknown is not absence.** A classification that removes a safeguard (for example "no Product data") needs positive, corroborated evidence bound to the actual target. Anything less fails closed. |

## Findings

### PF-02 / N-02: recovery ownership

**Invariant:** I-1.

**Correction:**
- `writerRecoveryRefusal` in `src/index.ts` runs before any withdrawal. It is used by both the generic `/api/admin/reconcile` and the product recovery route, and it requires:
  - the named case's ledger holds the run;
  - the entry's role is `writer`;
  - the ledger's own `reconcileRun` rule accepts the input on a copy with the run treated as inactive.
- An unneeded reconciliation (same amount, already applied) is answered without withdrawing.
- `DocumentAgent.withdrawDispatch({caseId, runId})` returns `mismatch` and writes nothing when:
  - the object is not that run;
  - its record belongs to another case.
- The withdrawal marker stores the case. `writerMayRun` treats `mismatch` as possibly active.

**Focused reproduction:**
- `test:product` "Residual N-02": a wrong case, a short reason or evidence, and an invalid amount each make no withdrawal call and leave the valid run dispatchable. The run then dispatches and is refused as `run_may_be_active`. The generic route has the same wrong-case refusal. **Fails on old** ("a dispatch withdrawal was attempted before validation").
- Shim "N-02: the dispatch withdrawal is bound…": wrong run and wrong case give `mismatch` with no marker. **Fails on old.**

**Regression evidence:** the CV-02 shim scenarios (withdrawn, interval and committed dispatch) pass with the bound call. `test:product` PF-02 and PF-06 recovery pass.

**Remaining limitation:**
- The precheck and the withdrawal are separate steps across objects. The ledger is re-validated by `reconcile` itself afterwards, which refuses any change in between.
- A judge or revision booking is refused as `not_a_writer_entry` on this route, as before.

### PF-03: durable execution authorization

**Invariant:** I-2.

**Correction:**
- **Generation counter.** OrganizationStore schema v5 adds `conversations.exec_gen`. A role change or removal that takes away `execution.approve` increments it for that user's conversations in the project, in the same transaction, and the audit records `executionInvalidated`.
- **Generation check.** `agentAccess({execGen})` refuses a mismatch ("execution authorization was withdrawn after this run was approved"). The production route captures the generation at admission. It travels in the admitted settings and is checked on every Writer check (`writer.admit`, `writer.stage`, `writer.continue`) and at delivery.
- **Writer start.** Authorization is re-checked after the R2 input hashing loop and immediately before `harness.submit`. Both are refusals: nothing has executed yet.
- **Think staging.** It uses `stageWorkspaceSourcesChecked`, which re-checks (`think.stage`, no audit) before each source read and before each workspace write. A refusal stops the loop.
- **In-progress work versus new work.**
  - A running Writer is cancelled by the guard (`writer.continue`).
  - A new start or staging is refused.
  - The conversation itself stays usable, and a new approval receives the new generation.

**Focused reproduction:**
- `test:product` "Residual PF-03": a downgrade to reviewer and restoration to cra with no check in between leave `writer.continue`, `writer.stage`, `writer.admit` and `delivery` refused for the old generation. The end-to-end start carries the generation. **Fails on old** ("writer.continue revived after revoke-then-restore").
- Shim "PF-03: a revocation after the input reads…" and "…immediately before harness submission…": refused, never submitted, with the generation on every check. **Both fail on old.**
- think-rt `product-staging.test.mjs`: a revocation during the staging loop stages and records only the sources staged before it, and makes no model call; a revocation between a source's read and its write stages nothing. **Both fail on old.**

**Regression evidence:** the existing PF-03 shim scenarios (guard enforcement, staging re-check, authorized run) pass.

**Remaining limitation:**
- Revocation is still not retroactive: bytes already staged are not recalled. The generation covers loss of `execution.approve`; other reductions use the existing permanent conversation lock.
- A Think turn already past staging is not cancelled.

### PF-06: Think reconciliation

**Invariant:** I-5.

**Correction (`ProjectAgent.reconcileRequest`):**
- The amount is canonicalized once with the ledger `round` (1e-6), and every comparison uses canonical values.
- After all asynchronous ledger reads, the row is re-read and the decision claimed in one synchronous step (`UPDATE … WHERE reconcile IS NULL`).
- A different claimed amount is refused without mutation. A same-amount caller continues with the winning decision (its reason and evidence).
- Both ledgers and the request record use the decision's amount.

**Focused reproduction (think-rt, real Think in workerd):**
- "the amount is canonicalized once": $0.01234567 is recorded as $0.012346 in the request, the case and the experiment, and same-amount and canonical-amount retries succeed. **Fails on old.**
- "concurrent conflicting reconciliations": a test-only hold delays the case-ledger read reply (the last read before the claim), so both callers have decided from an undecided row. Exactly one decision is claimed and applied. The other gets `a_different_reconciliation_is_recorded` without being persisted as resumable work. **Fails on old:** the loser overwrote the claim and returned `resumable: true`.

**Regression evidence:** "a REAL application interrupted after the decision is persisted and between ledger writes…" passes on both trees.
- A test-only `CaseLedger.reconcile` failure after the experiment ledger was applied leaves the decision `applying`.
- A different amount is refused, and `flushSettlements` resumes with the persisted decision until both ledgers and the request converge, each with one reconciliation.
- It exercises the real path the reviewer asked for. The earlier one-ledger PF-06 tests still pass.

**Remaining limitation:**
- Ledgers still reconcile in sequence (experiment, then case), so an interruption leaves one applied until the resume.
- The resume runs on the next `flushSettlements`.

### PF-07: staging audit

**Invariant:** I-6.

**Correction:**
- `stageWorkspaceSourcesChecked` returns the identities (key, digest) of the sources it actually wrote.
- `ProjectAgent` records exactly those (`blinded.agent_staged`), including after a mid-loop refusal.
- Sources that are not staged as text (binary originals) are never recorded as staged.

**Focused reproduction:** think-rt "PF-07: mixed text and binary sources…" runs a Product case with two Markdown sources and a binary DOCX template. It uses the real ProjectAgent, a fake Workers AI binding and a test-only organization stand-in. Only the two Markdown keys are recorded, and the check sequence is one authorization plus a read and write check per text source. **Fails on old.**

**Regression evidence:** the Writer and Reader staged and read records (`test:product` PF-07, shim PF-03/PF-07 staging) pass.

**Remaining limitation:** the organization stand-in is test-only. A real OrganizationStore with real Think runs only in a deployment.

### PF-08: effective settings

**Invariant:** I-7.

**Correction:**
- `src/runtime/writer-settings.ts` derives runtime, model, turn cap, tool profile, disallowed tools and image mode in one place.
- The Studio API states them in the execution contract and passes the complete admitted settings: those six, plus deadline, reservation and generation.
- `DocumentAgent.start` refuses a mismatch with its own derivation, or a reservation different from its limit, and names the differing keys. It persists `rec.admitted`.
- The harness configuration is built from the same derivation.
- Staging compares again, so a deployment whose settings changed after admission does not stage.
- Ordinary failed-abort and retry behaviour is unchanged (the existing PF-08 product test passes).

**Focused reproduction:**
- Shim "PF-08: approved lean profile vs effective full…" covers lean against full (toolProfile, disallowedTools), turn cap, image mode and reservation. Each is refused before submission; matching settings run and are persisted. **Fails on old:** only runtime and model were compared.
- Shim "PF-08: a run admitted under one configuration is not staged by a deployment whose effective settings differ…". **Fails on old.**

**Regression evidence:**
- `test:product` "Residual PF-03" asserts that every key reaches the agent.
- `test:product` PF-08 (renewed approval, abort and delete with active work) passes.

**Remaining limitation:**
- Admitted settings from code without this change (no new keys) are refused as a mismatch (fail closed).
- Judge and Revision use the same derivation but do not receive admitted settings from a product route; there is no product route for them.

### PF-10: DOCX `basedOn` toggle semantics

**Invariant:** I-8. A visibility that cannot be decided is not "visible".

**Correction:**
- `vanish` is a toggle property.
- When styles specify it at more than one level (a `basedOn` chain, or a character style over a paragraph style), or a style specifies it over a hidden document default, the run is **uncertain**: excluded from the text and reported, with `complete: false`.
- One level over a visible default, or no style level at all, is decided as before.
- Direct run properties stay absolute.
- Decompression limits are unchanged, and no rendering engine was added.

**Focused reproduction:** `test:product` "Residual PF-10" uses the reviewer's fixture: a hidden base style and a derived `vanish val=false`. The text is not visible and `complete` is false, and required content found only there needs attention. **Fails on old** ("toggle combination returned as visible text"). The earlier PF-10 residual test now expects the `shown-style` run to be uncertain instead of visible.

**Regression evidence:**
- Single-level hidden styles, paragraph and table styles, unreadable styles and the decompression budget are still handled as before.
- **Remaining limitation:** conservative. Some genuinely visible text in multi-level toggle chains is reported as uncertain instead of read. Colour, size and `webHidden` are still not modelled.

### PF-11: deployment target binding

**Invariant:** I-8.

**Correction:**
- `classifyTarget` (`scripts/lib/mode-vars.mjs`) binds the inspected host to the deployment target. The version reported by `/api/studio/status` must equal the single 100% version that `wrangler deployments status --env dev --json` reports for the environment `deploy()` changes.
- A different `MIRA_BASE`, a fronting route, a gradual deployment or an unreadable deployment leaves the state unknown, and the preflight refuses.
- Code that reports an isolation level is Product-capable whatever `/api/app` answers.
- "No Product" needs both of the following from that bound version:
  - no isolation level reported;
  - the Worker's own JSON `{"error":"not found"}` 404.
- A bare 404 is not evidence.
- Floor 2, schema compatibility, template seeding disabled and the credential check are unchanged.

**Focused reproduction:** `test:product` "Residual PF-11" checks:
- bound versus unbound targets;
- gradual and unreadable deployments;
- an unreported version;
- a non-Worker 404;
- an isolation level with a 404;
- that the compatibility decision reports the unbound target.

**Fails on old** (no binding; any 404 meant "no Product").

**Regression evidence:** `test:product` PF-11 (presets, floor, schema; expectations moved to schema 5) passes.

**Remaining limitation:**
- Not exercised against a live environment.
- The Dashboard, `wrangler rollback` and CI paths remain restricted by procedure only.
- Schema v5 also means a rollback target must read schema 5. Code at schema 4 is refused by the script once v5 is persisted.

### CV-03 / N-03: Reader delivery

**Invariant:** I-2 and I-3.

**Correction:**
- The post-parser audit RPC (`recordAgentUse`, kind `read`) runs inside `#readScopedOriginal`, bounded by the remaining deadline.
- Afterwards, authorization, deadline, closure, cancellation and the lease are checked again before the reading is returned.
- A failure after the parser ran returns `{executed: true, error, readerClosed}`, the existing post-execution contract, with no reading.

**Focused reproduction:** `test-original-reader` covers three N-03 cases, each with `recordAgentUse` held:
- revocation during the audit: no reading;
- deadline expiry during the audit: bounded (< 1.2 s), no reading;
- turn closure during the audit: no reading.

**All three fail on old.**

**Regression evidence:** the CV-03 tests (late reply after the deadline, closure during the RPC, a hold after container start) and "an authorized product read completes and records the read once" pass.

**Remaining limitation:** the audit record of a read whose reading was then withheld remains; it records that the parser read the source.

### N-01: Writer guard

**Invariant:** I-3 and I-4.

**Correction (`#guardTick`):**
- Order of each tick: the cost write, then the deadline or budget abort, then the force-stop escalation, then the Product authorization.
- All external calls are bounded: authorization uses `LIFECYCLE_TIMING.authorizationMs`; abort and stop use `withdrawMs`.
- `#patchGuard` merges into the stored guard.
- `#guardAbort` keeps the first `abortReason` and `abortRequestedAt`.
- An unanswered authorization check is retried. After `AUTH_UNANSWERED_LIMIT` (4) consecutive unanswered passes the run is cancelled as for a revocation (`auth:revoked` with "could not be established").

**Focused reproduction:** shim "N-01: paid running run, measured cost, authorization RPC never answers, abort never returns…" runs these steps:
1. A running paid Writer past its deadline has measured usage from the session log.
2. The organization store never answers, and `harness.abort` never returns.
3. Four ticks follow, none stalling.

It asserts:
- cost recorded;
- `deadline_exceeded` with one abort;
- after the grace, one container stop with `forcedStopAt`;
- the original `abortRequestedAt` and reason preserved;
- fail-closed authorization.

**Fails on old.**

**Regression evidence:** F8 deadline and escalation, the F1/F3 guard end conditions and the existing PF-03 guard scenarios pass.

**Remaining limitation:**
- Fail-closed takes up to 4 ticks (about 1 minute) of unanswered checks.
- The bounds are wall-clock limits on our waiting, not cancellation of the remote call.

## Verification (local, current tree)

| Check | Result |
|---|---|
| `tsc --noEmit` | clean |
| `npm run check` (dry-run) | pass |
| `test:product` | 43/43 |
| `test:shim` | 90/90 |
| `test-original-reader` | 29/29 |
| think-rt PF-06 (lifecycle) | 5/5 |
| think-rt `product-staging.test.mjs` | 3/3 |
| full `test:think-rt` | 93/93 (see note) |
| `test:unit` | 51/51 |
| `test:think-safety` | 17/17 |
| `test:accounting` | 12/12 |
| `test:dev-loop` | 7/7 |
| `test:s3-contracts` | 8/8 |

**Full `test:think-rt`:** the first run gave 91/93. Two `workspace.test.mjs` assertions still expected Writer instruction version `2026-12-04.1`, but `16e88bf` had deliberately changed it to `.2`. Those test expectations were updated (no code change) and both tests pass on rerun.

**E1 evidence:** the committed blobs are unchanged; for example, `raw/T01.json` at HEAD hashes to the recorded `e7d0db2c…`.
- `verify:e1-evidence` and `test:e1-preservation` fail in this working copy.
- The files were checked out with CRLF (`core.autocrlf=true`; `runs/` is not pinned to LF in `.gitattributes`) at 09:07 today, before this work began.
- The evidence was not touched. A fresh LF checkout of `runs/` is needed to rerun those checks; that is an owner decision because it rewrites working files.

## Not done (out of scope or not authorized)

- PM recovery, a deployment platform, full DOCX visual inspection, purge, drain and Slice 2.
- A live run of the preflight binding.
- Real Think against a real OrganizationStore.
- No deployment and no push.
