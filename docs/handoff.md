# Session handoff

## Baseline and deployment

- **Originals baseline** `200bccc` (`Add bounded original document tools to Think Studio`). The SIM-DAL local milestone adds reader boundary hardening, Studio publication checks and the corrected preview. Confirm the checkout with `git log -2 --oneline` and `git status --short --branch`.
- **Latest verified deployment** `mira-dev` echo version `82a936d1-3678-47ad-ba6a-48b7ba734ea3`, checked twice at SIM-HARBOR closure. Think, Timeline, the clinical workspace and paid Claude execution were disabled. This is the recorded restoration. The originals build has no Cloudflare runtime verification. [Closure and restoration record](experiments/clinical-workspace-owner-test-results.md#closure)
- **Gateway** Use the standing owner attestation. Reopen it only on concrete evidence of a configuration change, credential failure or provider routing mismatch. The known management API HTTP 403 and missing per-call credential metadata require no action. [Standing attestation](development.md#standing-mira-dev-ai-gateway-attestation)

## Milestones and evidence

| Milestone | Status and evidence |
|---|---|
| Independent E1-L | **Official FAIL**, 16/18 lookup correctness against the 90% gate. Confidential materials remain with the owner. [E1-L result](experiments/e1l-results.md) |
| First live Think Timeline | **Official FAIL**. Think read four sources and staged an XLSX. The final continuation was refused before dispatch at the estimated input limit. Both ledgers settled. The unchanged workbook was recovered from private R2 and is preserved under `runs/timeline-demo-01/`. [Result](experiments/think-timeline-first-live-results.md) · [Hashes](experiments/think-timeline-first-live-evidence.sha256) |
| Timeline engineering confirmation | **PASS** on the same frozen synthetic task. Final reply and authenticated XLSX delivery are Cloudflare runtime verified, with paired settlement and echo restoration. Originals are under `runs/timeline-demo-02/`. [Result](experiments/think-timeline-engineering-confirmation.md) · [Hashes](experiments/think-timeline-engineering-confirmation.sha256) |
| Interactive Studio | Implemented at `584ded9` and remediated at `910c6d5`. The owner confirmed all eight items on the local usability checklist before the live test. [Local procedure and reliability checks](experiments/clinical-workspace-owner-test.md) |
| SIM-HARBOR owner test | Two owner-submitted Studio turns are Cloudflare runtime verified and paid model verified using prepared readings. All eleven workbook evidence quotations matched the registered representations. Both ledgers settled known usage, and an authenticated download after echo matched the original workbook hash. Original replies, tracker and operational records are under `runs/workspace-owner-01/`. [Closure and artifact links](experiments/clinical-workspace-owner-test-results.md) · [Hashes](experiments/clinical-workspace-owner-test-evidence.sha256) |
| SIM-DAL original-document access | **Local owner PASS.** The owner personally confirmed all seven acceptance items using the corrected standalone Studio preview. The feature is implemented and locally exercised with a scripted reader and fake provider. The standalone engineering replay retrieved a hash-matched editable tracker. Real parsers, the original-reader container and Luna remain awaiting live verification. [Local acceptance and live procedure](experiments/original-document-owner-test.md#local-acceptance) · [Synthetic sources](../evals/clinical-originals/README.md) |

The Timeline confirmation and SIM-HARBOR owner test establish the behavior of those bounded live workflows. Independent clinical quality on unseen tasks remains open. Preserve the original E1, E1-L, E2, E3, Timeline and Studio evidence. The git-ignored `runs/` files transfer byte-for-byte, including the Gate 2 hash list. Preserve the `gate2-baseline` tag and the review files. Run `npm run verify:e1-evidence` and `npm run test:e1-preservation` after transferring the evidence. Missing evidence leaves preservation unverified. [E1 evidence manifest](experiments/e1-evidence.sha256) · [E2 conversion results](experiments/e2-conversion-results.md) · [E3 Timeline record](experiments/e3-document-timeline.md)

## Active design and open items

Think with GPT-6-Luna is the working agent. It chooses Skills, discovers evidence and decides how to answer and organize an artifact within the case. The optional Claude Code Harness remains available for specialist workflows. Use mature document tools and appropriately licensed Skills. Keep technical document guidance separate from clinical workflow judgment. The new bounded reader runs existing libraries directly through the case-scoped container boundary without using a second model. [Architecture](architecture.md) · [ADR-26 through ADR-28](decisions.md#adr-26-private-clinical-workspace)

Real parser execution, Korean fidelity, container startup, reuse, latency and compute cost remain open. The local preview simulates the reader and model. Native Office rendering and editing, OCR and complex layout are deferred. Studio carries one eligible prior exchange. Broader conversation and CRA knowledge, company SOPs, Skill authoring and promotion, and wider independent clinical evaluation remain open. [Limitations](limitations.md)

## Next session

The targeted reader review and local owner milestone are closed. Both E1 preservation checks passed. The live proposal uses the three original fixtures plus a separate PDF table appendix. It requests $0.20 of Luna reservations and a $0.05 compute allowance, with a full-limit projection of about $0.133 for the named resources. [ADR-28](decisions.md#adr-28-original-document-tools-for-think) · [Live authorization proposal](experiments/original-document-owner-test.md#proposed-separate-authorization)

1. The owner approved live testing on the prior baseline. That preflight found a fresh template record but no bounded no-model entry point. Approve the revised checkout, the case-pinned echo deployment and one diagnostic execution before proceeding. The approved model and compute allocations stay the same. [Operator preflight](experiments/original-document-owner-test.md#run-the-operator-only-diagnostic-after-approval)
2. Verify the trusted snapshot, real parsers, container termination and compute evidence with the diagnostic. After the preflight passes and the revised baseline is approved for live use, activate the approved Luna profile. The owner submits both requests personally. [Live authorization proposal](experiments/original-document-owner-test.md#proposed-separate-authorization)
3. After successful original-document workflow verification, plan native workspace Skill drafting with owner-reviewed promotion of a specific revision.

```powershell
npm run typecheck
node --import ./scripts/shim/register.mjs --test scripts/test-original-reader.mjs
npm run test:think-safety
node --test --test-timeout=180000 scripts/think-rt/workspace.test.mjs scripts/think-rt/timeline.test.mjs
node scripts/think-rt/workspace-preview.mjs --originals
```

Use a real Python 3 for local checks. Run `npm run test:think-rt` after SDK changes. For setup, the test matrix and porting evidence, see [development](development.md).

## Authorization boundary

Use synthetic data and the existing local setup. Deployments, paid calls, chargeable container work, new resources, dependency installs or changes, and credential changes require separate owner approval. Keep echo defaults, paired accounting, authorization and artifact integrity controls. Do not add automatic retries, put sealed evaluation material in the workspace or push without owner approval. [Shared project rules](../AGENTS.md)
