# Mira Document Agent foundation: remediation report (2026-11-27)

For independent targeted acceptance review. The independent review (`2026-11-27-document-agent-foundation-review.md`) is preserved unchanged. Baseline of the review: f6cad10. Remediation commits: see the Commit column (all changes ship in two commits; later commits listed under "Commits" fix gaps found while testing).

## 0. Status in one paragraph
All eight findings and the additional corrections are implemented and verified with non-LLM tests that execute the real code (pure modules under Node, and the real `DocumentAgent`, `CaseLedger` and Studio API classes under Node against stubs). **Nothing is deployed**: `mira-dev` still runs the pre-remediation code and no deployed test was run. No paid call, no new resource, no real clinical data. Live provider cancellation and gateway-side spending limits remain unverified.

## 1. Method and what each kind of evidence means
- **Reproduced on the baseline** = the same scenario run against the real f6cad10 classes (`git archive f6cad10`, loaded with `scripts/shim/`) showed the defect; the fixed tree passes the same scenario. Findings 1, 2, 3, 5, 7 and the zero-budget defect.
- **Statically confirmed** = confirmed by reading the code; no runnable reproduction was practical without a container and R2. Findings 4, 6, 8 (for 6 and 4 the new behaviour is tested; the baseline behaviour is not run).
- **Unit tests** (`npm run test:unit`, 29): pure decision modules the Worker executes, plus `verify-docx.py` on fixture DOCX files.
- **Shim scenarios** (`npm run test:shim`, 16 on the fixed tree; the same scenarios 9/9 reproduce defects on f6cad10): real `DocumentAgent`, `CaseLedger`, Studio API; fake storage, fake harness, fake R2. A Durable Object's call serialization is emulated where it matters (selftest shim), not proven.
- **Selftest under the shim** (`npm run test:selftest-shim`, 20/20): the Worker's own simulated-usage self-test, including new remediation checks.
- **Real artifacts**: the new verifier was run on the real D11 template and the preserved Gate 2 and revised drafts (section 4).
- **Not done**: any deployed Cloudflare test. Required authorization is listed in section 6.

## 2. Findings
Commits: **900cd68** = code, tests, scripts, config; **d68e6d0** = docs and the preserved review; the report commit that adds this file; plus the small fixes noted below.

### Finding 1: guard re-arms forever, run shown live
- **Original:** after `container_lost` / `not_started` the run is saved as `settled` without `collectedAt`; the guard stops only on `collectedAt`/collected/failed/refused, so it re-arms every 15 s forever and the UI shows the run live (`document-agent.ts:316,454-462`, `api.ts:47`).
- **Evidence:** REPRODUCED on f6cad10: a legacy lost-container record makes `guard.onJob` return `{rescheduleAt}` (`F1 guard job after a lost-container run`).
- **Root cause:** terminal state was inferred from several fields instead of one explicit marker; each end path set a different subset.
- **Correction:** `RunRecord.outcome` is the single terminal marker (`succeeded|partial|aborted|deadline|failed|lost|not_started|refused`); every end path goes through one `#finish` (persist ledger intent, persist outcome, deliver intent). `guardPlan` ends the job only for a terminal run whose accounting was delivered; legacy records are derived (`isTerminal`, `outcomeOf`). `finished` in the UI uses the same function. A lost run is never shown as completed (outcome `lost`, spend uncertain).
- **Regression tests:** unit F1 x4; shim "F1 guard job after a lost-container run", "guard ends for every explicit terminal outcome" (7 outcomes), "terminal run with an undelivered ledger settlement is retried, then the guard ends".
- **Result:** baseline reproduces; fixed 29/29 unit, 16/16 shim.
- **Remaining:** the DO end path with a real container is not exercised (needs a deployed echo run).

### Finding 2: unguarded administrative execution
- **Original:** `/api/tasks` in paid mode starts a run with no `limitUsd`, no case, so no guard abort and no ledger settlement.
- **Evidence:** REPRODUCED: baseline `start()` with the paid gate open submits (`submitted:true, limitUsd:null`).
- **Root cause:** the accounting seam was an optional argument.
- **Correction:** `paidStartRefusal`: paid execution requires a case budget reservation. The `/api/tasks` route refuses before waking the agent, and `DocumentAgent.start` refuses (defense in depth). Echo behaviour unchanged.
- **Tests:** unit `F2`; shim "F2 admin start of a paid run without a case budget reservation" (baseline starts, fixed refuses).
- **Remaining:** earlier paid Gate 1/2 style runs through `/api/tasks` are no longer possible by design.

### Finding 3: premature budget release
- **Original:** any thrown `startStudio` releases the reservation at $0; later settlements are ignored (`api.ts:268-270`, `case.ts:111-126`).
- **Evidence:** REPRODUCED twice: Studio start where the DO accepted the run but the request failed (baseline: released, `lateSettleRecorded:false`); agent whose `harness.submit` throws (baseline: record stays `staging`, nothing accounted).
- **Root cause:** release was the failure handler, with no check of what the run recorded; settlement was first-writer-wins with no notion of uncertainty.
- **Correction:** `startFailureAction` releases only on a confirmed pre-execution failure (no durable record, or `refused`); a recorded run keeps its reservation (it settles itself); an unreadable run is kept and flagged `uncertain` (blocks further paid starts). A failure after `submit` stops the run and is accounted as uncertain spend, never zero. `release` refuses uncertain runs. Settlement is idempotent: first report wins, a late report can only raise, a lower one is ignored; a reconciled run is not changed by late reports. The agent persists the ledger intent before the outcome and the guard retries undelivered intents (bounded to about 1 hour; then recorded as `ledger:failed` and the run can be closed by the operator, see finding 7).
- **Tests:** unit F3 x4, repeated/late/delayed settlement x3, duplicate/concurrent; shim F3 (agent and API), uncertain-start scenario; selftest shim.
- **Remaining:** the 15 s retry loop and the ledger Durable Object under real eviction are not exercised.

### Finding 4: partial artifacts treated as collected
- **Original:** `status:"collected"`, `artifactsAvailable:true` whenever any verified deliverable exists, regardless of abort/failure (`document-agent.ts:492-504`).
- **Evidence:** statically confirmed (the collection path needs a container and R2); the new classification and the gating are tested.
- **Root cause:** artifact availability was computed from files only, not from the execution outcome.
- **Correction:** `classifyOutcome` combines execution status, owner abort, guard abort (budget, usage, deadline), container state and collection results. Only `succeeded` sets `artifactsAvailable`; other runs keep their collected deliverables with `partialArtifacts:true` (downloadable, labelled in the UI). Judge and Revision use `checkJudgeTarget` / `checkRevisionLineage` (server side) and refuse non-succeeded runs. Legacy records: a `collected` record is `succeeded` only if `execution.status==="done"` and no abort reason; otherwise `partial`. The three preserved runs (Gate 2 writer, Judge, Revision) still derive `succeeded`.
- **Tests:** unit F4 x2 + legacy outcome assertions; shim "base run that ended aborted is refused for Judge and Revision".
- **Remaining:** `#step` -> classify -> collect is not run with a container.

### Finding 5: lineage and findings validation
- **Original:** `/revise` accepts any Judge and base run, no unique ids, no schema.
- **Evidence:** REPRODUCED: mismatched Judge run, duplicate ids and an invalid category are all accepted (HTTP 202) on the baseline.
- **Root cause:** the Studio page enforced consistency; the server did not.
- **Correction:** `checkRevisionLineage` (same case, base is a writer/revision run, `judge.parentRunId === base.runId`, both succeeded); `validateFindings` (schema, categories, severities, evidence shape, unique ids, limits; one bad finding rejects the file); unknown ids are rejected, not dropped; apply and reject may not overlap. Judge ids are namespaced `JF-nn` in the Studio and in `selected-findings.json` (the Judge's own `findings.json` is not rewritten and keeps `originalId`); the revision brief states that JF ids are unrelated to the CRA follow-up `F-nn` ids. The UI shows invalid-findings errors.
- **Tests:** unit F5 x4 (including the preserved real findings still validating); shim x4 plus the valid path (202) and unknown ids (400).
- **Remaining:** the existing case now shows `JF-03` instead of `F-03` (revision notes in ADR-12 use the old ids).

### Finding 6: verification scope
- **Original:** hard protected-field checks only with content controls; signature check compared counts.
- **Evidence:** statically confirmed; new behaviour tested with fixtures and real artifacts.
- **Root cause:** one pass/fail flag could not express "not checkable".
- **Correction:** `verify-docx.py` compares the table grid and every template-empty cell cell by cell (hard with content controls), makes header/footer changes hard failures, and marks checks that cannot be performed `na` (plain-table templates, nested tables). The Studio computes a level: `failed | limited | structural_ok | not_performed`, lists reasons and deliverables that were not checked, and never says the document is correct. No new engine; stdlib `xml.etree` only.
- **Tests:** unit F6 x3 (levels; fixtures: filled signature cell, changed header, added paragraph, swapped cell all fail hard; plain-table template reports `na`/limited).
- **Result on real artifacts:** section 4.
- **Remaining:** forms without content controls can never be fully verified automatically; XLSX/PDF/Markdown deliverables are not verified; the real docx Skill `validate.py` was a stub in these local tests.

### Finding 7: operator reconciliation
- **Original:** `reconcile` had no route; the doc promised an operator action.
- **Evidence:** REPRODUCED: on the baseline `reconcile` erases the spend of an active run with no reason and no record.
- **Correction:** `POST /api/admin/reconcile` (admin token only) with `caseId, runId, costUsd, reason, evidence` (reason and evidence mandatory). Refused if the run may be active or cannot be read, is an imported baseline, or has nothing unresolved; idempotent for the same amount; a different amount for an already reconciled run is refused. The audit record (previous state, resulting state, reason, evidence, time) is stored with the run and returned; `GET /api/admin/ledger/<case>` reads it. It also closes a finished run whose settlement was never delivered. Procedure documented in `docs/development.md`.
- **Tests:** unit F7 x4 (including the Studio token cannot authorize an admin route); shim reconcile scenario; selftest shim; `test:studio-auth` now lists both routes (not run: needs a deployed Worker).
- **Remaining:** the route-level 401 for the Studio token is not run against a deployed Worker.

### Finding 8: wall-clock limit
- **Original:** no deadline; a hung run holds its container and reservation.
- **Evidence:** statically confirmed (no deadline code exists).
- **Correction:** `MIRA_RUN_DEADLINE_MIN` (default 30) enforced by the durable guard job from staging, independent of browsers and of readable usage; at the deadline the guard requests an abort and records `deadline_exceeded` and the request time; if the run is still not terminal 5 minutes later it stops the container once (`forcedStopAt`). Collected artifacts and usage are preserved when the abort takes effect (outcome `deadline`); if the stop loses the container the outcome is `lost`.
- **Tests:** unit F8 x3; shim "deadline aborts a run past the limit", "escalation stops the container once".
- **Remaining:** whether a live abort or container stop actually terminates an in-flight provider request is UNVERIFIED; the deadline counts from staging and does not include init time.

### Additional corrections
- **Zero budget:** `parseBudget`: explicit `0` means no spending, invalid values fail closed to 0, never a fallback (baseline reproduced: `0` became the positive defaults and a start succeeded). Ledger and API refuse with `budget_zero`.
- **Duplicate starts:** an identical active run (role, label, parent) is refused (`duplicate_active`); duplicate run ids are refused.
- **Case-list pagination:** recorded as a backlog item (`docs/architecture.md`, `docs/development.md`); not implemented.

## 3. Test results (this session, no deploy, no model)
| Check | Result |
|---|---|
| `npm run typecheck` | pass |
| `npm run check` (dry-run bundle, no upload) | pass |
| `npm run test:unit` | 29/29 |
| `npm run test:shim` (fixed tree) | 16/16 |
| shim scenarios on f6cad10 (baseline) | 9/9 reproduce the expected defects |
| `npm run test:selftest-shim` | 20/20 (16 existing + 4 remediation checks); first run was 12/16 until Durable Object call serialization was emulated in the shim, a shim fidelity gap, not a code defect |
| evidence hashes | judge-eval 3/3, rev-eval 4/4, gate2-baseline 12/12; tag `gate2-baseline` present |
| Not run | `test:studio-auth`, `test:studio-e2e`, deployed `/api/admin/selftest`, any container run |

## 4. Real-artifact evidence for finding 6
New `verify-docx.py` with the real D11 template (42 table cells, 17 content controls, 4 protected cells) and the preserved drafts (the docx Skill validator replaced by a stub that prints PASSED, so only the new checks are evidence):
- Original Gate 2 draft: HARD FAIL on "text outside content controls identical to the template" (the added REVIEW DRAFT banner), all other checks pass (table grid 42/42, 4 protected cells still empty).
- Revised draft (ADR-12): every check passes (grid identical, 4 protected cells empty, headers/footers unchanged).

## 5. Behaviour changes the owner will notice
- Judge ids display as `JF-nn` (F-03 becomes JF-03 in the existing case).
- A second concurrent run with the same role, label and parent is refused (`duplicate_active`).
- One uncertain start (or lost run) blocks all paid starts in that case until an operator reconciles it.
- Runs that were aborted, failed, lost or hit the deadline show their outcome, keep downloadable partial artifacts, and cannot be sent to the Judge or revised.
- The 30-minute deadline counts from staging; `/api/tasks` no longer runs paid tasks.
- The verification block can now say "limited" or "not performed".

## 6. What was not verified and what needs separate authorization
- **Not deployed:** `mira-dev` still runs the defective code. Authorization needed: an echo-only deploy of mira-dev, then `npm run test:studio-auth` (covers the new reconcile and ledger routes), `npm run test:studio-e2e` (new lineage and JF checks), the deployed selftest (20 checks), and an echo run through the real container end path (this is where finding 4's `#step` path and finding 1's lost-container path would actually run).
- **Never verified in any test:** live abort of a running Claude Code process, a container stop in flight, and gateway-side spend limits.
- **UI:** `app.js` changes are syntax-checked only; not rendered in a browser after this change.

## 7. Known remaining limitations and unaddressed review items
- The DO end path (`#step`) and the harness are covered by pure-function tests and API gating tests, not by a run with a container.
- If ledger delivery exhausts its retries the run stays unsettled and is not flagged uncertain; the operator can close it with the reconcile route (evidence required).
- Low items from the review left unchanged: the acknowledgement is a record, not a control; upload content is not type-validated; inputs are buffered at staging; the Studio is single-tenant with one token; `runs/` evidence is git-ignored (local only); no token rate limiting; compute cost is not in the ledger.
- Judge setup differs from the writer's, so snapshot seeding (off) would not apply to judges.
- Per-run limits and the deadline are estimates and requests, not hard caps.
