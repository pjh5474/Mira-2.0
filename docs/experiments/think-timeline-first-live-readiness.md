# Think-only Timeline first-live readiness

This is the pre-deployment readiness snapshot. See the [first live result](think-timeline-first-live-results.md) for the run and restored deployment.

Current implementation is committed at `f693ed1` (`54705ef..f693ed1`). The feature is locally exercised with the pinned Think SDK and fake provider; it has not been deployed or tested with a live full-task Luna request.

## Implemented and locally exercised

- An explicit Timeline task profile uses the existing metered Luna Responses boundary. The E1-L routing profile and its five-invocation limit remain unchanged.
- Think can discover and read a bounded, read-only workspace of registered synthetic TXT/MD originals, activate the existing clinical Skills, and publish one editable Timeline/Sources/Open questions XLSX through the existing Studio path.
- Publication checks authorized source identity, exact quote occurrence, supported source location and workbook structure. These checks establish provenance and structure, not semantic entailment or clinical correctness; the agent remains responsible for interpreting evidence.
- Artifact creation is idempotent and create-only in R2. Failed put/read-back can recover the same claim without replacing a completed artifact or discarding accounting evidence.
- Cumulative reservation, invocation admission, deadline, unknown-usage handling and paired ledger settlement remain fail-closed. Echo restoration and emergency shutdown are separate from financial reconciliation.
- Pinned-SDK local integration retrieved and inspected an editable workbook. Fake-provider coverage does not establish live model competence or artifact quality.

## Live execution gate

No live full-task call or deployment has been authorized or performed. The first demonstration requires a separate owner authorization. Use the procedure and frozen synthetic request in [the Timeline demonstration runbook](think-timeline-demo.md). It requires a fresh synthetic case, exactly four approved fixture files, the verified private development environment and BYOK route, one $0.03 reservation, at most ten invocations, a 120-second inference deadline, no retries and no Claude execution. Do not resubmit after a timeout. Stop on provider rejection, unknown usage, unexpected execution, accounting inconsistency or mode drift.

After completion or a stop, restore echo and verify the exact restored deployment version twice. Preserve the experiment ledger and any unresolved spend; a shutdown does not settle accounting. The $0.03 is an application reservation based on estimated usage, not a provider-enforced charge cap.

Captured Luna compatibility evidence supports the tested Responses route, but the first live Timeline task remains necessary to assess tool selection, task quality, latency and workbook usefulness. No live result should be inferred from local fake-provider success.

## Limitations

- Sources are limited to short synthetic UTF-8 TXT/MD files; PDF representation registration is not part of this first task.
- Source quotes and locations are syntactically checked. Semantic support, date-role assignment, site/version applicability and clinical correctness require human review.
- Immediate staged-workspace cleanup during infrastructure loss and live cancellation behavior remain unverified.
- Per-call BYOK credential-source evidence remains unavailable in Gateway records; retain the owner-attested provider-only setting and request-level enforcement.
- The official E1-L result remains FAIL. This Timeline demonstration is a separate full-task workflow and does not change that result.

See [architecture](../architecture.md), [decisions](../decisions/README.md), and [limitations](../limitations.md) for the project-level records.
