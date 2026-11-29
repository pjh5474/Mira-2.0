# Session handoff

## Baseline and deployment

- **Originals baseline** The owner-approved local milestone is `9ed9f9901c8d283bf596014487286e8de02f5e73`. The HTTP diagnostic correction is `2006514970b7e9ff2e93c95f1112cd27d5f22731`. The prebuilt-reader commit replaces snapshot startup for Think. Confirm the checkout with `git log -2 --oneline` and `git status --short --branch`.
- **Latest verified deployment** `mira-dev` echo version `09281368-49e0-4a0b-a68c-00e9068dbd6b`, checked twice after the failed SIM-DAL snapshot diagnostic. Think, Timeline, the clinical workspace, the diagnostic and paid Claude execution were disarmed. The image-based reader has yet to deploy. Preserve the failed receipt and restoration under `runs/sim-dal-originals-01/`.
- **Gateway** Use the standing owner attestation. Reopen it only on concrete evidence of a configuration change, credential failure or provider routing mismatch. The known management API HTTP 403 and missing per-call credential metadata require no action. [Standing attestation](development.md#standing-mira-dev-ai-gateway-attestation)

## Milestones and evidence

| Milestone | Status and evidence |
|---|---|
| Independent E1-L | **Official FAIL**, 16/18 lookup correctness against the 90% gate. Confidential materials remain with the owner. [E1-L result](experiments/e1l-results.md) |
| First live Think Timeline | **Official FAIL**. Think read four sources and staged an XLSX. The final continuation was refused before dispatch at the estimated input limit. Both ledgers settled. The unchanged workbook was recovered from private R2 and is preserved under `runs/timeline-demo-01/`. [Result](experiments/think-timeline-first-live-results.md) · [Hashes](experiments/think-timeline-first-live-evidence.sha256) |
| Timeline engineering confirmation | **PASS** on the same frozen synthetic task. Final reply and authenticated XLSX delivery are Cloudflare runtime verified, with paired settlement and echo restoration. Originals are under `runs/timeline-demo-02/`. [Result](experiments/think-timeline-engineering-confirmation.md) · [Hashes](experiments/think-timeline-engineering-confirmation.sha256) |
| Interactive Studio | Implemented at `584ded9` and remediated at `910c6d5`. The owner confirmed all eight items on the local usability checklist before the live test. [Local procedure and reliability checks](experiments/clinical-workspace-owner-test.md) |
| SIM-HARBOR owner test | Two owner-submitted Studio turns are Cloudflare runtime verified and paid model verified using prepared readings. All eleven workbook evidence quotations matched the registered representations. Both ledgers settled known usage, and an authenticated download after echo matched the original workbook hash. Original replies, tracker and operational records are under `runs/workspace-owner-01/`. [Closure and artifact links](experiments/clinical-workspace-owner-test-results.md) · [Hashes](experiments/clinical-workspace-owner-test-evidence.sha256) |
| SIM-DAL original-document access | **Local owner PASS.** The corrected Studio preview confirmed all seven items and the engineering replay retrieved a hash-matched editable tracker. The historical Cloudflare diagnostic stopped before staging after 58.161 seconds of observed placement. The prebuilt path is implemented and locally exercised against a stub container. The image build and real parser execution are blocked on an approved Linux builder. [Local acceptance and live procedure](experiments/original-document-owner-test.md#local-acceptance) · [Synthetic sources](../evals/clinical-originals/README.md) |

The Timeline confirmation and SIM-HARBOR owner test establish the behavior of those bounded live workflows. Independent clinical quality on unseen tasks remains open. Preserve the original E1, E1-L, E2, E3, Timeline and Studio evidence. The git-ignored `runs/` files transfer byte-for-byte, including the Gate 2 hash list. Preserve the `gate2-baseline` tag and the review files. Run `npm run verify:e1-evidence` and `npm run test:e1-preservation` after transferring the evidence. Missing evidence leaves preservation unverified. [E1 evidence manifest](experiments/e1-evidence.sha256) · [E2 conversion results](experiments/e2-conversion-results.md) · [E3 Timeline record](experiments/e3-document-timeline.md)

## Active design and open items

Think with GPT-6-Luna is the working agent. It chooses Skills, discovers evidence and decides how to answer and organize an artifact within the case. The optional Claude Code Harness remains available for specialist workflows. Use mature document tools and appropriately licensed Skills. Keep technical document guidance separate from clinical workflow judgment. The new bounded reader runs existing libraries directly through the case-scoped container boundary without using a second model. [Architecture](architecture.md) · [ADR-26 through ADR-28](decisions.md#adr-26-private-clinical-workspace)

Real parser execution, Korean fidelity, container startup, reuse, latency and compute cost remain open. The local preview simulates the reader and model. Native Office rendering and editing, OCR and complex layout are deferred. Studio carries one eligible prior exchange. Broader conversation and CRA knowledge, company SOPs, Skill authoring and promotion, and wider independent clinical evaluation remain open. [Limitations](limitations.md)

## Next session

The approved SIM-DAL experiment uses the already registered three originals and separate PDF table appendix. The owner approved one image build using existing approved Linux capacity, one push and echo deployment, one diagnostic, and conditional Luna activation for two owner turns. The approved compute plan is 484 instance-seconds including the failed historical allocation. The allowances remain $0.20 in Luna reservations and $0.05 in container compute. [ADR-29](decisions.md#adr-29-prebuilt-document-reader-on-the-existing-container-binding) · [Approved limits](experiments/original-document-owner-test.md#approved-limits-and-synthetic-compute-policy)

1. The installed Docker Desktop Linux backend is stopped, the daemon endpoint is absent and no other approved builder is configured. Resume when an approved Linux builder is available. Build and push once, replace the dev Dockerfile image source with the pushed digest, commit the digest and deploy in echo. [Build and diagnostic procedure](experiments/original-document-owner-test.md#build-deploy-and-run-one-approved-diagnostic)
2. With the existing case and four fixture hashes, run the new one-shot diagnostic. Verify image, toolchain, same-process privileges, original integrity, real parsers, placement and termination. Use full allocated seconds and record actual usage as unknown if attribution is unavailable and all required safety evidence is verified. The historical reservation and receipt remain preserved. Activate Luna after engineering acceptance and verify version, image and limits twice. Only the owner submits requests. [Owner turns](experiments/original-document-owner-test.md#owner-turns-and-acceptance-evidence)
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
